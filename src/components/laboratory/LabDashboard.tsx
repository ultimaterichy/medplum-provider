// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Card,
  Grid,
  Group,
  Modal,
  Paper,
  RingProgress,
  Stack,
  Tabs,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { formatDate, getReferenceString } from '@medplum/core';
import type { DiagnosticReport, Patient, Practitioner, ServiceRequest, Specimen } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconAlertCircle,
  IconCheck,
  IconClock,
  IconFlask,
  IconFlask2,
  IconDroplet,
  IconHistory,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { LabOrderForm } from '../clinical/LabOrderForm';
import { PatientSearch } from '../common/PatientSearch';
import { LabHistory } from './LabHistory';
import { LabWorklist } from './LabWorklist';
import { ResultValidation } from './ResultValidation';
import { SampleCollection } from './SampleCollection';

const SERVICE_CATEGORY_SYSTEM = 'https://syntelyx-emr.com/service-category';

interface LabStats {
  ordersReceived: number;
  samplesCollected: number;
  resultsReleased: number;
  pendingValidation: number;
  averageTat: string;
}

interface OrderWithDetails {
  order: ServiceRequest;
  patient?: Patient;
  requester?: Practitioner;
  specimen?: Specimen;
  report?: DiagnosticReport;
}

export function LabDashboard(): JSX.Element {
  const medplum = useMedplum();
  const [activeTab, setActiveTab] = useState<string | null>('orders');
  const [orders, setOrders] = useState<OrderWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<LabStats>({
    ordersReceived: 0,
    samplesCollected: 0,
    resultsReleased: 0,
    pendingValidation: 0,
    averageTat: '-',
  });
  const [newOrderModalOpened, { open: openNewOrderModal, close: closeNewOrderModal }] = useDisclosure(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // Load lab orders
  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      // Get today's date range
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];

      // Fetch lab service requests
      const serviceRequests = await medplum.searchResources('ServiceRequest', {
        category: `${SERVICE_CATEGORY_SYSTEM}|laboratory`,
        _sort: '-_lastUpdated',
        _count: '200',
      });

      // Fetch related resources in parallel
      const ordersWithDetails: OrderWithDetails[] = await Promise.all(
        serviceRequests.map(async (order) => {
          const patientId = order.subject?.reference?.split('/')[1];
          const requesterId = order.requester?.reference?.split('/')[1];

          const [patient, requester, reports] = await Promise.all([
            patientId ? medplum.readResource('Patient', patientId).catch(() => undefined) : undefined,
            requesterId ? medplum.readResource('Practitioner', requesterId).catch(() => undefined) : undefined,
            medplum.searchResources('DiagnosticReport', {
              'based-on': getReferenceString(order),
              _count: '1',
            }),
          ]);

          const specimens = patientId
            ? await medplum
                .searchResources('Specimen', { subject: `Patient/${patientId}`, _count: '10' })
                .then((specs) => specs.filter((s) => s.request?.some((r) => r.reference === getReferenceString(order))))
                .catch(() => [])
            : [];

          return {
            order,
            patient,
            requester,
            specimen: specimens[0],
            report: reports[0],
          };
        })
      );

      setOrders(ordersWithDetails);

      // Calculate stats
      const todayOrders = ordersWithDetails.filter((o) => o.order.authoredOn?.startsWith(todayStr));
      const collected = ordersWithDetails.filter((o) => o.specimen);
      const released = ordersWithDetails.filter((o) => o.report?.status === 'final');
      const pendingValidation = ordersWithDetails.filter(
        (o) => o.report?.status === 'preliminary'
      );

      setStats({
        ordersReceived: todayOrders.length,
        samplesCollected: collected.filter((o) => o.order.authoredOn?.startsWith(todayStr)).length,
        resultsReleased: released.filter((o) => o.report?.issued?.startsWith(todayStr)).length,
        pendingValidation: pendingValidation.length,
        averageTat: calculateAverageTat(released),
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const categorizedOrders = useMemo(() => {
    const newOrders = orders.filter(
      (o) => o.order.status === 'active' && !o.specimen
    );
    const pendingCollection = orders.filter(
      (o) => o.order.status === 'active' && !o.specimen
    );
    const inProcessing = orders.filter(
      (o) => o.specimen && (!o.report || o.report.status === 'registered' || o.report.status === 'cancelled')
    );
    const pendingValidation = orders.filter(
      (o) => o.report?.status === 'preliminary'
    );
    const completedToday = orders.filter((o) => {
      const today = new Date().toISOString().split('T')[0];
      return o.report?.status === 'final' && o.report?.issued?.startsWith(today);
    });

    return {
      newOrders,
      pendingCollection,
      inProcessing,
      pendingValidation,
      completedToday,
    };
  }, [orders]);

  const handleOrderUpdate = useCallback(() => {
    loadOrders();
  }, [loadOrders]);

  const handleNewOrderSuccess = useCallback(() => {
    closeNewOrderModal();
    setSelectedPatient(null);
    loadOrders();
  }, [closeNewOrderModal, loadOrders]);

  const handleOpenNewOrder = useCallback(() => {
    setSelectedPatient(null);
    openNewOrderModal();
  }, [openNewOrderModal]);

  return (
    <Stack gap="lg">
      {/* Header */}
      <Group justify="space-between">
        <Group gap="xs">
          <ThemeIcon size="lg" variant="light" color="blue">
            <IconFlask size={24} />
          </ThemeIcon>
          <Title order={2}>Laboratory Dashboard</Title>
        </Group>
        <Text c="dimmed">{formatDate(new Date().toISOString())}</Text>
      </Group>

      {/* Stats Cards */}
      <Grid>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Orders Received"
            value={stats.ordersReceived}
            subtitle="Today"
            color="blue"
            icon={<IconFlask2 size={24} />}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Samples Collected"
            value={stats.samplesCollected}
            subtitle="Today"
            color="cyan"
            icon={<IconDroplet size={24} />}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Results Released"
            value={stats.resultsReleased}
            subtitle="Today"
            color="green"
            icon={<IconCheck size={24} />}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Avg. Turnaround"
            value={stats.averageTat}
            subtitle="Time"
            color="orange"
            icon={<IconClock size={24} />}
          />
        </Grid.Col>
      </Grid>

      {/* Queue Summary */}
      <Grid>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Card shadow="sm" padding="lg" radius="md" withBorder>
            <Group justify="space-between" mb="md">
              <Text fw={500}>Queue Summary</Text>
              <RingProgress
                size={80}
                thickness={8}
                sections={[
                  { value: getPercentage(categorizedOrders.newOrders.length, orders.length), color: 'blue' },
                  { value: getPercentage(categorizedOrders.inProcessing.length, orders.length), color: 'yellow' },
                  { value: getPercentage(categorizedOrders.pendingValidation.length, orders.length), color: 'orange' },
                  { value: getPercentage(categorizedOrders.completedToday.length, orders.length), color: 'green' },
                ]}
              />
            </Group>
            <Stack gap="xs">
              <QueueItem
                label="New Orders"
                count={categorizedOrders.newOrders.length}
                color="blue"
              />
              <QueueItem
                label="Pending Collection"
                count={categorizedOrders.pendingCollection.length}
                color="cyan"
              />
              <QueueItem
                label="In Processing"
                count={categorizedOrders.inProcessing.length}
                color="yellow"
              />
              <QueueItem
                label="Pending Validation"
                count={categorizedOrders.pendingValidation.length}
                color="orange"
              />
              <QueueItem
                label="Completed Today"
                count={categorizedOrders.completedToday.length}
                color="green"
              />
            </Stack>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          {/* Alerts */}
          {categorizedOrders.pendingValidation.length > 0 && (
            <Card shadow="sm" padding="md" radius="md" withBorder mb="md" bg="orange.0">
              <Group>
                <IconAlertCircle size={20} color="var(--mantine-color-orange-6)" />
                <Text size="sm" c="orange.8">
                  {categorizedOrders.pendingValidation.length} result(s) pending validation
                </Text>
              </Group>
            </Card>
          )}

          {/* Main Tabs */}
          <Card shadow="sm" padding="md" radius="md" withBorder>
            <Tabs value={activeTab} onChange={setActiveTab}>
              <Tabs.List>
                <Tabs.Tab value="orders" leftSection={<IconFlask2 size={16} />}>
                  Orders Queue
                  {categorizedOrders.newOrders.length > 0 && (
                    <Badge size="xs" ml="xs" color="blue">
                      {categorizedOrders.newOrders.length}
                    </Badge>
                  )}
                </Tabs.Tab>
                <Tabs.Tab value="collection" leftSection={<IconDroplet size={16} />}>
                  Sample Collection
                  {categorizedOrders.pendingCollection.length > 0 && (
                    <Badge size="xs" ml="xs" color="cyan">
                      {categorizedOrders.pendingCollection.length}
                    </Badge>
                  )}
                </Tabs.Tab>
                <Tabs.Tab value="worklist" leftSection={<IconFlask size={16} />}>
                  Processing
                  {categorizedOrders.inProcessing.length > 0 && (
                    <Badge size="xs" ml="xs" color="yellow">
                      {categorizedOrders.inProcessing.length}
                    </Badge>
                  )}
                </Tabs.Tab>
                <Tabs.Tab value="validation" leftSection={<IconCheck size={16} />}>
                  Validation
                  {categorizedOrders.pendingValidation.length > 0 && (
                    <Badge size="xs" ml="xs" color="orange">
                      {categorizedOrders.pendingValidation.length}
                    </Badge>
                  )}
                </Tabs.Tab>
                <Tabs.Tab value="history" leftSection={<IconHistory size={16} />}>
                  History
                </Tabs.Tab>
              </Tabs.List>

              <Tabs.Panel value="orders" pt="md">
                <LabWorklist
                  orders={categorizedOrders.newOrders}
                  loading={loading}
                  onUpdate={handleOrderUpdate}
                  onNewOrder={handleOpenNewOrder}
                  showActions
                />
              </Tabs.Panel>

              <Tabs.Panel value="collection" pt="md">
                <SampleCollection
                  orders={categorizedOrders.pendingCollection}
                  loading={loading}
                  onUpdate={handleOrderUpdate}
                />
              </Tabs.Panel>

              <Tabs.Panel value="worklist" pt="md">
                <LabWorklist
                  orders={categorizedOrders.inProcessing}
                  loading={loading}
                  onUpdate={handleOrderUpdate}
                  showResults
                />
              </Tabs.Panel>

              <Tabs.Panel value="validation" pt="md">
                <ResultValidation
                  orders={categorizedOrders.pendingValidation}
                  loading={loading}
                  onUpdate={handleOrderUpdate}
                />
              </Tabs.Panel>

              <Tabs.Panel value="history" pt="md">
                <LabHistory />
              </Tabs.Panel>
            </Tabs>
          </Card>
        </Grid.Col>
      </Grid>

      <Modal
        opened={newOrderModalOpened}
        onClose={closeNewOrderModal}
        title="New Lab Order"
        size="xl"
      >
        {!selectedPatient ? (
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              Search and select a patient to create a lab order
            </Text>
            <PatientSearch onSelect={setSelectedPatient} />
          </Stack>
        ) : (
          <LabOrderForm
            patient={selectedPatient}
            onSuccess={handleNewOrderSuccess}
            onCancel={() => setSelectedPatient(null)}
          />
        )}
      </Modal>
    </Stack>
  );
}

// Helper components
interface StatsCardProps {
  title: string;
  value: number | string;
  subtitle: string;
  color: string;
  icon: React.ReactNode;
}

function StatsCard({ title, value, subtitle, color, icon }: StatsCardProps): JSX.Element {
  return (
    <Paper shadow="sm" radius="md" p="md" withBorder>
      <Group justify="space-between">
        <div>
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            {title}
          </Text>
          <Text fw={700} size="xl">
            {value}
          </Text>
          <Text size="xs" c="dimmed">
            {subtitle}
          </Text>
        </div>
        <ThemeIcon size={48} radius="md" variant="light" color={color}>
          {icon}
        </ThemeIcon>
      </Group>
    </Paper>
  );
}

interface QueueItemProps {
  label: string;
  count: number;
  color: string;
}

function QueueItem({ label, count, color }: QueueItemProps): JSX.Element {
  return (
    <Group justify="space-between">
      <Text size="sm">{label}</Text>
      <Badge size="sm" variant="light" color={color}>
        {count}
      </Badge>
    </Group>
  );
}

function calculateAverageTat(completedOrders: OrderWithDetails[]): string {
  if (completedOrders.length === 0) return '-';

  const tats = completedOrders
    .filter((o) => o.order.authoredOn && o.report?.issued)
    .map((o) => {
      const ordered = new Date(o.order.authoredOn!).getTime();
      const completed = new Date(o.report!.issued!).getTime();
      return (completed - ordered) / (1000 * 60 * 60); // Hours
    });

  if (tats.length === 0) return '-';

  const avg = tats.reduce((a, b) => a + b, 0) / tats.length;
  if (avg < 1) return `${Math.round(avg * 60)}m`;
  return `${avg.toFixed(1)}h`;
}

function getPercentage(value: number, total: number): number {
  if (total === 0) return 0;
  return (value / total) * 100;
}
