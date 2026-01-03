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
import { formatDate } from '@medplum/core';
import { useMedplum } from '@medplum/react';
import {
  IconAlertCircle,
  IconCash,
  IconClock,
  IconClipboardList,
  IconCurrencyNaira,
  IconFileInvoice,
  IconReceipt,
  IconShieldCheck,
} from '@tabler/icons-react';
// Note: IconCheck removed - not used in this component
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { ChargeCapture } from './ChargeCapture';
import { InsuranceClaims } from './InsuranceClaims';
import { InvoiceGenerator } from './InvoiceGenerator';
import { OrderToBilling } from './OrderToBilling';
import { PatientBilling } from './PatientBilling';
import { PaymentCollection } from './PaymentCollection';

interface BillingStats {
  pendingInvoices: number;
  todayCollections: number;
  outstandingBalance: number;
  insurancePending: number;
  cashRevenue: number;
  insuranceRevenue: number;
}

export function BillingDashboard(): JSX.Element {
  const medplum = useMedplum();
  const [activeTab, setActiveTab] = useState<string | null>('pending-orders');
  const [stats, setStats] = useState<BillingStats>({
    pendingInvoices: 0,
    todayCollections: 0,
    outstandingBalance: 0,
    insurancePending: 0,
    cashRevenue: 0,
    insuranceRevenue: 0,
  });
  const [_loading, setLoading] = useState(true);

  // Load billing stats
  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date().toISOString().split('T')[0];

      const [allInvoices, allPayments, allClaims] = await Promise.all([
        medplum.searchResources('Invoice', { _count: '500' }),
        medplum.searchResources('PaymentReconciliation', { _count: '500' }),
        medplum.searchResources('Claim', { _count: '200' }),
      ]);

      const pendingInvoices = allInvoices.filter((inv) => inv.status === 'issued').length;

      const outstandingBalance = allInvoices
        .filter((inv) => inv.status === 'issued')
        .reduce((sum, inv) => sum + (inv.totalNet?.value || 0), 0);

      const todayPayments = allPayments.filter((p) => p.paymentDate === today || p.created?.startsWith(today));
      const todayCollections = todayPayments.reduce((sum, p) => sum + (p.paymentAmount?.value || 0), 0);

      const insurancePending = allClaims.filter(
        (claim) => claim.status === 'active' || claim.status === 'draft'
      ).length;

      let cashRevenue = 0;
      let insuranceRevenue = 0;

      for (const payment of allPayments) {
        const amount = payment.paymentAmount?.value || 0;
        const method = payment.detail?.[0]?.type?.coding?.[0]?.code;

        if (method === 'insurance') {
          insuranceRevenue += amount;
        } else {
          cashRevenue += amount;
        }
      }

      setStats({
        pendingInvoices,
        todayCollections,
        outstandingBalance,
        insurancePending,
        cashRevenue,
        insuranceRevenue,
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const totalRevenue = stats.cashRevenue + stats.insuranceRevenue;
  const cashPercentage = totalRevenue > 0 ? (stats.cashRevenue / totalRevenue) * 100 : 50;

  return (
    <Stack gap="lg">
      {/* Header */}
      <Group justify="space-between">
        <Group gap="xs">
          <ThemeIcon size="lg" variant="light" color="green">
            <IconCurrencyNaira size={24} />
          </ThemeIcon>
          <Title order={2}>Billing Dashboard</Title>
        </Group>
        <Text c="dimmed">{formatDate(new Date().toISOString())}</Text>
      </Group>

      {/* Stats Cards */}
      <Grid>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Today's Collections"
            value={`₦${stats.todayCollections.toLocaleString()}`}
            icon={<IconCash size={24} />}
            color="green"
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Pending Invoices"
            value={stats.pendingInvoices}
            icon={<IconFileInvoice size={24} />}
            color="blue"
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Outstanding Balance"
            value={`₦${stats.outstandingBalance.toLocaleString()}`}
            icon={<IconClock size={24} />}
            color="orange"
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Insurance Pending"
            value={stats.insurancePending}
            icon={<IconShieldCheck size={24} />}
            color="cyan"
          />
        </Grid.Col>
      </Grid>

      {/* Revenue Summary */}
      <Grid>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Card shadow="sm" padding="lg" radius="md" withBorder>
            <Group justify="space-between" mb="md">
              <Text fw={500}>Revenue Breakdown</Text>
              <RingProgress
                size={80}
                thickness={8}
                sections={[
                  { value: cashPercentage, color: 'green' },
                  { value: 100 - cashPercentage, color: 'blue' },
                ]}
              />
            </Group>
            <Stack gap="xs">
              <Group justify="space-between">
                <Group gap="xs">
                  <Badge size="xs" color="green" variant="filled" />
                  <Text size="sm">Cash/POS</Text>
                </Group>
                <Text size="sm" fw={500}>₦{stats.cashRevenue.toLocaleString()}</Text>
              </Group>
              <Group justify="space-between">
                <Group gap="xs">
                  <Badge size="xs" color="blue" variant="filled" />
                  <Text size="sm">Insurance</Text>
                </Group>
                <Text size="sm" fw={500}>₦{stats.insuranceRevenue.toLocaleString()}</Text>
              </Group>
              <Group justify="space-between" mt="sm" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
                <Text size="sm" fw={600}>Total Revenue</Text>
                <Text size="sm" fw={700}>₦{totalRevenue.toLocaleString()}</Text>
              </Group>
            </Stack>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          {/* Alerts */}
          {stats.outstandingBalance > 1000000 && (
            <Card shadow="sm" padding="md" radius="md" withBorder mb="md" bg="orange.0">
              <Group>
                <IconAlertCircle size={20} color="var(--mantine-color-orange-6)" />
                <Text size="sm" c="orange.8">
                  High outstanding balance - consider follow-up on overdue invoices
                </Text>
              </Group>
            </Card>
          )}

          {/* Main Tabs */}
          <Card shadow="sm" padding="md" radius="md" withBorder>
            <Tabs value={activeTab} onChange={setActiveTab}>
              <Tabs.List>
                <Tabs.Tab value="pending-orders" leftSection={<IconClipboardList size={16} />}>
                  Unbilled Charges
                </Tabs.Tab>
                <Tabs.Tab value="invoices" leftSection={<IconFileInvoice size={16} />}>
                  Invoices
                </Tabs.Tab>
                <Tabs.Tab value="payments" leftSection={<IconCash size={16} />}>
                  Payments
                </Tabs.Tab>
                <Tabs.Tab value="charges" leftSection={<IconReceipt size={16} />}>
                  Charges
                </Tabs.Tab>
                <Tabs.Tab value="patient" leftSection={<IconCurrencyNaira size={16} />}>
                  Patient Billing
                </Tabs.Tab>
                <Tabs.Tab value="insurance" leftSection={<IconShieldCheck size={16} />}>
                  Insurance Claims
                </Tabs.Tab>
              </Tabs.List>

              <Tabs.Panel value="pending-orders" pt="md">
                <OrderToBilling onUpdate={loadStats} />
              </Tabs.Panel>

              <Tabs.Panel value="invoices" pt="md">
                <InvoiceGenerator onUpdate={loadStats} />
              </Tabs.Panel>

              <Tabs.Panel value="payments" pt="md">
                <PaymentCollection onUpdate={loadStats} />
              </Tabs.Panel>

              <Tabs.Panel value="charges" pt="md">
                <ChargeCapture />
              </Tabs.Panel>

              <Tabs.Panel value="patient" pt="md">
                <PatientBilling />
              </Tabs.Panel>

              <Tabs.Panel value="insurance" pt="md">
                <InsuranceClaims />
              </Tabs.Panel>
            </Tabs>
          </Card>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}

interface StatsCardProps {
  title: string;
  value: number | string;
  icon: React.ReactNode;
  color: string;
}

function StatsCard({ title, value, icon, color }: StatsCardProps): JSX.Element {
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
        </div>
        <ThemeIcon size={48} radius="md" variant="light" color={color}>
          {icon}
        </ThemeIcon>
      </Group>
    </Paper>
  );
}
