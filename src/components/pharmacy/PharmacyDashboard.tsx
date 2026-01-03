// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Card,
  Grid,
  Group,
  Paper,
  RingProgress,
  Stack,
  Tabs,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { formatDate, getReferenceString } from '@medplum/core';
import type { ChargeItem, Invoice, MedicationDispense, MedicationRequest, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconAlertCircle,
  IconCheck,
  IconClock,
  IconHistory,
  IconPill,
  IconShoppingCart,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DispensedHistory } from './DispensedHistory';
import { DispensingForm } from './DispensingForm';
import { DrugInventory } from './DrugInventory';
import { PrescriptionQueue } from './PrescriptionQueue';

interface PharmacyStats {
  prescriptionsReceived: number;
  dispensed: number;
  pendingPickup: number;
  lowStockItems: number;
  averageWaitTime: string;
}

export type PaymentStatus = 'unpaid' | 'invoiced' | 'paid' | 'no-charge';

export interface PrescriptionWithDetails {
  prescription: MedicationRequest;
  patient?: Patient;
  prescriber?: Practitioner;
  dispense?: MedicationDispense;
  paymentStatus: PaymentStatus;
}

export function PharmacyDashboard(): JSX.Element {
  const medplum = useMedplum();
  const [activeTab, setActiveTab] = useState<string | null>('queue');
  const [prescriptions, setPrescriptions] = useState<PrescriptionWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPrescription, setSelectedPrescription] = useState<PrescriptionWithDetails | null>(null);
  const [stats, setStats] = useState<PharmacyStats>({
    prescriptionsReceived: 0,
    dispensed: 0,
    pendingPickup: 0,
    lowStockItems: 0,
    averageWaitTime: '-',
  });

  // Load prescriptions
  const loadPrescriptions = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];

      const [requests, allChargeItems, allInvoices] = await Promise.all([
        medplum.searchResources('MedicationRequest', {
          status: 'active,completed,on-hold',
          _sort: '-_lastUpdated',
          _count: '200',
        }),
        medplum.searchResources('ChargeItem', { _count: '500' }),
        medplum.searchResources('Invoice', { _count: '500' }),
      ]);

      const chargeItemsByOrder = new Map<string, ChargeItem>();
      for (const ci of allChargeItems) {
        const orderRef = ci.supportingInformation?.[0]?.reference;
        if (orderRef) {
          chargeItemsByOrder.set(orderRef, ci);
        }
      }

      const invoicesByChargeItem = new Map<string, Invoice>();
      for (const inv of allInvoices) {
        for (const lineItem of inv.lineItem || []) {
          const chargeRef = lineItem.chargeItemReference?.reference;
          if (chargeRef) {
            invoicesByChargeItem.set(chargeRef, inv);
          }
        }
      }

      const getPaymentStatus = (rx: MedicationRequest): PaymentStatus => {
        if (!rx.id) return 'no-charge';
        const rxRef = `MedicationRequest/${rx.id}`;
        const chargeItem = chargeItemsByOrder.get(rxRef);

        if (!chargeItem) return 'no-charge';
        if (chargeItem.status === 'billable') return 'unpaid';
        if (chargeItem.status === 'not-billable') return 'no-charge';

        if (chargeItem.status === 'billed' && chargeItem.id) {
          const chargeRef = `ChargeItem/${chargeItem.id}`;
          const invoice = invoicesByChargeItem.get(chargeRef);
          if (invoice?.status === 'balanced') return 'paid';
          return 'invoiced';
        }

        return 'unpaid';
      };

      const prescriptionsWithDetails: PrescriptionWithDetails[] = await Promise.all(
        requests.map(async (rx) => {
          const patientId = rx.subject?.reference?.split('/')[1];
          const requesterId = rx.requester?.reference?.split('/')[1];

          const [patient, prescriber, dispenses] = await Promise.all([
            patientId ? medplum.readResource('Patient', patientId).catch(() => undefined) : undefined,
            requesterId ? medplum.readResource('Practitioner', requesterId).catch(() => undefined) : undefined,
            medplum.searchResources('MedicationDispense', {
              prescription: getReferenceString(rx),
              _count: '1',
            }),
          ]);

          return {
            prescription: rx,
            patient,
            prescriber,
            dispense: dispenses[0],
            paymentStatus: getPaymentStatus(rx),
          };
        })
      );

      setPrescriptions(prescriptionsWithDetails);

      // Calculate stats
      const todayPrescriptions = prescriptionsWithDetails.filter(
        (p) => p.prescription.authoredOn?.startsWith(todayStr)
      );
      const dispensed = prescriptionsWithDetails.filter(
        (p) => p.dispense?.status === 'completed'
      );
      const pendingPickup = prescriptionsWithDetails.filter(
        (p) => p.dispense?.status === 'preparation'
      );

      setStats({
        prescriptionsReceived: todayPrescriptions.length,
        dispensed: dispensed.filter((p) => p.dispense?.whenHandedOver?.startsWith(todayStr)).length,
        pendingPickup: pendingPickup.length,
        lowStockItems: 0, // Would be calculated from inventory
        averageWaitTime: calculateAverageWaitTime(dispensed),
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadPrescriptions();
  }, [loadPrescriptions]);

  const categorizedPrescriptions = useMemo(() => {
    const queue = prescriptions.filter(
      (p) => (p.prescription.status === 'active' || p.prescription.status === 'on-hold') && !p.dispense
    );
    const onHold = prescriptions.filter((p) => p.prescription.status === 'on-hold' && !p.dispense);
    const processing = prescriptions.filter((p) => p.dispense?.status === 'in-progress');
    const readyForPickup = prescriptions.filter((p) => p.dispense?.status === 'preparation');
    const completedToday = prescriptions.filter((p) => {
      const today = new Date().toISOString().split('T')[0];
      return p.dispense?.status === 'completed' && p.dispense?.whenHandedOver?.startsWith(today);
    });

    return { queue, onHold, processing, readyForPickup, completedToday };
  }, [prescriptions]);

  const handlePrescriptionUpdate = useCallback(() => {
    loadPrescriptions();
    setSelectedPrescription(null);
  }, [loadPrescriptions]);

  const handleSelectPrescription = useCallback((prescription: PrescriptionWithDetails) => {
    setSelectedPrescription(prescription);
    setActiveTab('dispense');
  }, []);

  return (
    <Stack gap="lg">
      {/* Header */}
      <Group justify="space-between">
        <Group gap="xs">
          <ThemeIcon size="lg" variant="light" color="teal">
            <IconPill size={24} />
          </ThemeIcon>
          <Title order={2}>Pharmacy Dashboard</Title>
        </Group>
        <Text c="dimmed">{formatDate(new Date().toISOString())}</Text>
      </Group>

      {/* Stats Cards */}
      <Grid>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Prescriptions"
            value={stats.prescriptionsReceived}
            subtitle="Today"
            color="blue"
            icon={<IconPill size={24} />}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Dispensed"
            value={stats.dispensed}
            subtitle="Today"
            color="green"
            icon={<IconCheck size={24} />}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Ready for Pickup"
            value={stats.pendingPickup}
            subtitle="Waiting"
            color="orange"
            icon={<IconShoppingCart size={24} />}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Avg. Wait Time"
            value={stats.averageWaitTime}
            subtitle="Processing"
            color="cyan"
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
                  { value: getPercentage(categorizedPrescriptions.queue.length, prescriptions.length), color: 'blue' },
                  { value: getPercentage(categorizedPrescriptions.processing.length, prescriptions.length), color: 'yellow' },
                  { value: getPercentage(categorizedPrescriptions.readyForPickup.length, prescriptions.length), color: 'orange' },
                  { value: getPercentage(categorizedPrescriptions.completedToday.length, prescriptions.length), color: 'green' },
                ]}
              />
            </Group>
            <Stack gap="xs">
              <QueueItem
                label="Pending"
                count={categorizedPrescriptions.queue.length - categorizedPrescriptions.onHold.length}
                color="blue"
              />
              <QueueItem
                label="On Hold"
                count={categorizedPrescriptions.onHold.length}
                color="red"
              />
              <QueueItem
                label="Processing"
                count={categorizedPrescriptions.processing.length}
                color="yellow"
              />
              <QueueItem
                label="Ready for Pickup"
                count={categorizedPrescriptions.readyForPickup.length}
                color="orange"
              />
              <QueueItem
                label="Completed Today"
                count={categorizedPrescriptions.completedToday.length}
                color="green"
              />
            </Stack>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          {/* Alerts */}
          {stats.lowStockItems > 0 && (
            <Card shadow="sm" padding="md" radius="md" withBorder mb="md" bg="red.0">
              <Group>
                <IconAlertCircle size={20} color="var(--mantine-color-red-6)" />
                <Text size="sm" c="red.8">
                  {stats.lowStockItems} item(s) are running low on stock
                </Text>
              </Group>
            </Card>
          )}

          {/* Main Tabs */}
          <Card shadow="sm" padding="md" radius="md" withBorder>
            <Tabs value={activeTab} onChange={setActiveTab}>
              <Tabs.List>
                <Tabs.Tab value="queue" leftSection={<IconPill size={16} />}>
                  Prescription Queue
                  {categorizedPrescriptions.queue.length > 0 && (
                    <Badge size="xs" ml="xs" color="blue">
                      {categorizedPrescriptions.queue.length}
                    </Badge>
                  )}
                </Tabs.Tab>
                <Tabs.Tab value="dispense" leftSection={<IconShoppingCart size={16} />}>
                  Dispensing
                </Tabs.Tab>
                <Tabs.Tab value="history" leftSection={<IconHistory size={16} />}>
                  Dispensed History
                </Tabs.Tab>
                <Tabs.Tab value="inventory" leftSection={<IconPill size={16} />}>
                  Inventory
                </Tabs.Tab>
              </Tabs.List>

              <Tabs.Panel value="queue" pt="md">
                <PrescriptionQueue
                  prescriptions={categorizedPrescriptions.queue}
                  loading={loading}
                  onSelect={handleSelectPrescription}
                  onUpdate={handlePrescriptionUpdate}
                />
              </Tabs.Panel>

              <Tabs.Panel value="dispense" pt="md">
                {selectedPrescription ? (
                  <DispensingForm
                    prescription={selectedPrescription}
                    onSuccess={handlePrescriptionUpdate}
                    onCancel={() => setSelectedPrescription(null)}
                  />
                ) : (
                  <Card withBorder padding="xl">
                    <Stack align="center" gap="sm">
                      <IconPill size={48} color="var(--mantine-color-gray-5)" />
                      <Text c="dimmed">Select a prescription from the queue to dispense</Text>
                    </Stack>
                  </Card>
                )}
              </Tabs.Panel>

              <Tabs.Panel value="history" pt="md">
                <DispensedHistory />
              </Tabs.Panel>

              <Tabs.Panel value="inventory" pt="md">
                <DrugInventory />
              </Tabs.Panel>
            </Tabs>
          </Card>
        </Grid.Col>
      </Grid>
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

function calculateAverageWaitTime(dispensed: PrescriptionWithDetails[]): string {
  const withTimes = dispensed.filter(
    (p) => p.prescription.authoredOn && p.dispense?.whenHandedOver
  );

  if (withTimes.length === 0) return '-';

  const times = withTimes.map((p) => {
    const ordered = new Date(p.prescription.authoredOn!).getTime();
    const completed = new Date(p.dispense!.whenHandedOver!).getTime();
    return (completed - ordered) / (1000 * 60); // Minutes
  });

  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  if (avg < 60) return `${Math.round(avg)}m`;
  return `${(avg / 60).toFixed(1)}h`;
}

function getPercentage(value: number, total: number): number {
  if (total === 0) return 0;
  return (value / total) * 100;
}
