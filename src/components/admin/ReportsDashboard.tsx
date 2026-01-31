// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Button,
  Card,
  Grid,
  Group,
  NativeSelect,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { formatDate } from '@medplum/core';
import { useMedplum } from '@medplum/react';
import {
  IconCalendar,
  IconChartBar,
  IconCurrencyNaira,
  IconDownload,
  IconFlask,
  IconPill,
  IconUsers,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

interface ReportData {
  dailyCensus: {
    date: string;
    newPatients: number;
    outpatientVisits: number;
    inpatientAdmissions: number;
    discharges: number;
  }[];
  departmentStats: {
    department: string;
    visits: number;
    revenue: number;
  }[];
  labStats: {
    testsOrdered: number;
    testsCompleted: number;
    averageTat: string;
    pendingResults: number;
  };
  pharmacyStats: {
    prescriptionsFilled: number;
    prescriptionsPending: number;
    lowStockItems: number;
  };
  revenueData: {
    period: string;
    cash: number;
    insurance: number;
    pending: number;
  }[];
}

const REPORT_TYPES = [
  { value: 'daily-census', label: 'Daily Census Report', icon: IconUsers },
  { value: 'revenue', label: 'Revenue Report', icon: IconCurrencyNaira },
  { value: 'department', label: 'Department Statistics', icon: IconChartBar },
  { value: 'lab-tat', label: 'Lab TAT Report', icon: IconFlask },
  { value: 'pharmacy', label: 'Pharmacy Stock Report', icon: IconPill },
];

export function ReportsDashboard(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState('daily-census');
  const [dateFrom, setDateFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 7);
    return date.toISOString().split('T')[0];
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().split('T')[0]);
  const [reportData, setReportData] = useState<ReportData | null>(null);

  // Load report data
  const loadReportData = useCallback(async () => {
    setLoading(true);
    try {
      // In a real implementation, these would be actual FHIR queries
      // For now, using mock data to demonstrate the UI

      const [encounters, labOrders, rxOrders] = await Promise.all([
        medplum.search('Encounter', { date: `ge${dateFrom}`, _summary: 'count' }),
        medplum.search('ServiceRequest', {
          category: 'https://syntelyx-emr.com/service-category|laboratory',
          _summary: 'count',
        }),
        medplum.search('MedicationRequest', { _summary: 'count' }),
      ]);

      // Generate mock report data based on actual counts
      const mockData: ReportData = {
        dailyCensus: generateDailyCensusData(dateFrom, dateTo, encounters.total || 0),
        departmentStats: [
          { department: 'Outpatient', visits: Math.floor((encounters.total || 0) * 0.6), revenue: 2500000 },
          { department: 'Emergency', visits: Math.floor((encounters.total || 0) * 0.15), revenue: 800000 },
          { department: 'Inpatient', visits: Math.floor((encounters.total || 0) * 0.1), revenue: 1500000 },
          { department: 'Laboratory', visits: labOrders.total || 0, revenue: 600000 },
          { department: 'Pharmacy', visits: rxOrders.total || 0, revenue: 900000 },
        ],
        labStats: {
          testsOrdered: labOrders.total || 0,
          testsCompleted: Math.floor((labOrders.total || 0) * 0.85),
          averageTat: '2.5h',
          pendingResults: Math.floor((labOrders.total || 0) * 0.15),
        },
        pharmacyStats: {
          prescriptionsFilled: Math.floor((rxOrders.total || 0) * 0.9),
          prescriptionsPending: Math.floor((rxOrders.total || 0) * 0.1),
          lowStockItems: 12,
        },
        revenueData: generateRevenueData(dateFrom, dateTo),
      };

      setReportData(mockData);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, dateFrom, dateTo]);

  useEffect(() => {
    loadReportData();
  }, [loadReportData]);

  const handleExport = useCallback(() => {
    notifications.show({
      title: 'Export Started',
      message: 'Report is being generated for download...',
      color: 'blue',
      icon: <IconDownload size={16} />,
    });
    // In a real implementation, generate and download a file
  }, []);

  const renderReport = () => {
    if (loading) {
      return (
        <Stack gap="md">
          <Skeleton height={200} />
          <Skeleton height={300} />
        </Stack>
      );
    }

    if (!reportData) {
      return <Text c="dimmed">No data available</Text>;
    }

    switch (selectedReport) {
      case 'daily-census':
        return <DailyCensusReport data={reportData.dailyCensus} />;
      case 'revenue':
        return <RevenueReport data={reportData.revenueData} />;
      case 'department':
        return <DepartmentReport data={reportData.departmentStats} />;
      case 'lab-tat':
        return <LabTatReport data={reportData.labStats} />;
      case 'pharmacy':
        return <PharmacyReport data={reportData.pharmacyStats} />;
      default:
        return <Text c="dimmed">Select a report type</Text>;
    }
  };

  return (
    <Stack gap="md">
      {/* Report Selection */}
      <Card withBorder padding="md">
        <Group justify="space-between">
          <Group>
            <NativeSelect
              label="Report Type"
              value={selectedReport}
              onChange={(e) => setSelectedReport(e.target.value)}
              data={REPORT_TYPES.map((r) => ({ value: r.value, label: r.label }))}
              style={{ width: 220 }}
            />
            <TextInput
              label="From"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              leftSection={<IconCalendar size={16} />}
            />
            <TextInput
              label="To"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              leftSection={<IconCalendar size={16} />}
            />
            <Button mt={24} onClick={loadReportData} loading={loading}>
              Generate
            </Button>
          </Group>
          <Button
            variant="light"
            leftSection={<IconDownload size={16} />}
            onClick={handleExport}
            mt={24}
          >
            Export
          </Button>
        </Group>
      </Card>

      {/* Report Content */}
      <Card withBorder padding="md">
        <Title order={4} mb="md">
          {REPORT_TYPES.find((r) => r.value === selectedReport)?.label}
        </Title>
        {renderReport()}
      </Card>
    </Stack>
  );
}

// Report Components
function DailyCensusReport({ data }: { data: ReportData['dailyCensus'] }): JSX.Element {
  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        <SummaryCard
          label="Total New Patients"
          value={data.reduce((sum, d) => sum + d.newPatients, 0)}
        />
        <SummaryCard
          label="Outpatient Visits"
          value={data.reduce((sum, d) => sum + d.outpatientVisits, 0)}
        />
        <SummaryCard
          label="Admissions"
          value={data.reduce((sum, d) => sum + d.inpatientAdmissions, 0)}
        />
        <SummaryCard
          label="Discharges"
          value={data.reduce((sum, d) => sum + d.discharges, 0)}
        />
      </SimpleGrid>

      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Date</Table.Th>
            <Table.Th>New Patients</Table.Th>
            <Table.Th>OPD Visits</Table.Th>
            <Table.Th>Admissions</Table.Th>
            <Table.Th>Discharges</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.map((row) => (
            <Table.Tr key={row.date}>
              <Table.Td>{formatDate(row.date)}</Table.Td>
              <Table.Td>{row.newPatients}</Table.Td>
              <Table.Td>{row.outpatientVisits}</Table.Td>
              <Table.Td>{row.inpatientAdmissions}</Table.Td>
              <Table.Td>{row.discharges}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

function RevenueReport({ data }: { data: ReportData['revenueData'] }): JSX.Element {
  const totals = data.reduce(
    (acc, d) => ({
      cash: acc.cash + d.cash,
      insurance: acc.insurance + d.insurance,
      pending: acc.pending + d.pending,
    }),
    { cash: 0, insurance: 0, pending: 0 }
  );

  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        <SummaryCard label="Cash Payments" value={`₦${totals.cash.toLocaleString()}`} />
        <SummaryCard label="Insurance" value={`₦${totals.insurance.toLocaleString()}`} />
        <SummaryCard label="Pending" value={`₦${totals.pending.toLocaleString()}`} />
        <SummaryCard
          label="Total Revenue"
          value={`₦${(totals.cash + totals.insurance).toLocaleString()}`}
        />
      </SimpleGrid>

      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Period</Table.Th>
            <Table.Th>Cash</Table.Th>
            <Table.Th>Insurance</Table.Th>
            <Table.Th>Pending</Table.Th>
            <Table.Th>Total</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.map((row) => (
            <Table.Tr key={row.period}>
              <Table.Td>{row.period}</Table.Td>
              <Table.Td>₦{row.cash.toLocaleString()}</Table.Td>
              <Table.Td>₦{row.insurance.toLocaleString()}</Table.Td>
              <Table.Td>₦{row.pending.toLocaleString()}</Table.Td>
              <Table.Td>₦{(row.cash + row.insurance).toLocaleString()}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

function DepartmentReport({ data }: { data: ReportData['departmentStats'] }): JSX.Element {
  const totalVisits = data.reduce((sum, d) => sum + d.visits, 0);
  const totalRevenue = data.reduce((sum, d) => sum + d.revenue, 0);

  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 2 }}>
        <SummaryCard label="Total Visits" value={totalVisits} />
        <SummaryCard label="Total Revenue" value={`₦${totalRevenue.toLocaleString()}`} />
      </SimpleGrid>

      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Department</Table.Th>
            <Table.Th>Visits</Table.Th>
            <Table.Th>Revenue</Table.Th>
            <Table.Th>% of Total</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.map((row) => (
            <Table.Tr key={row.department}>
              <Table.Td>{row.department}</Table.Td>
              <Table.Td>{row.visits}</Table.Td>
              <Table.Td>₦{row.revenue.toLocaleString()}</Table.Td>
              <Table.Td>{((row.visits / totalVisits) * 100).toFixed(1)}%</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

function LabTatReport({ data }: { data: ReportData['labStats'] }): JSX.Element {
  return (
    <Grid>
      <Grid.Col span={{ base: 6, sm: 3 }}>
        <SummaryCard label="Tests Ordered" value={data.testsOrdered} />
      </Grid.Col>
      <Grid.Col span={{ base: 6, sm: 3 }}>
        <SummaryCard label="Tests Completed" value={data.testsCompleted} />
      </Grid.Col>
      <Grid.Col span={{ base: 6, sm: 3 }}>
        <SummaryCard label="Average TAT" value={data.averageTat} />
      </Grid.Col>
      <Grid.Col span={{ base: 6, sm: 3 }}>
        <SummaryCard label="Pending Results" value={data.pendingResults} />
      </Grid.Col>
    </Grid>
  );
}

function PharmacyReport({ data }: { data: ReportData['pharmacyStats'] }): JSX.Element {
  return (
    <Grid>
      <Grid.Col span={{ base: 6, sm: 4 }}>
        <SummaryCard label="Prescriptions Filled" value={data.prescriptionsFilled} />
      </Grid.Col>
      <Grid.Col span={{ base: 6, sm: 4 }}>
        <SummaryCard label="Pending" value={data.prescriptionsPending} />
      </Grid.Col>
      <Grid.Col span={{ base: 6, sm: 4 }}>
        <SummaryCard label="Low Stock Items" value={data.lowStockItems} color="orange" />
      </Grid.Col>
    </Grid>
  );
}

function SummaryCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number | string;
  color?: string;
}): JSX.Element {
  return (
    <Paper withBorder p="md">
      <Text size="xs" c="dimmed" tt="uppercase">
        {label}
      </Text>
      <Text size="xl" fw={700} c={color}>
        {value}
      </Text>
    </Paper>
  );
}

// Helper functions to generate mock data
function generateDailyCensusData(
  from: string,
  to: string,
  totalEncounters: number
): ReportData['dailyCensus'] {
  const data: ReportData['dailyCensus'] = [];
  const startDate = new Date(from);
  const endDate = new Date(to);
  const days = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
  const avgPerDay = Math.ceil(totalEncounters / (days || 1));

  for (let i = 0; i <= days; i++) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + i);
    data.push({
      date: date.toISOString().split('T')[0],
      newPatients: Math.floor(Math.random() * 20) + 5,
      outpatientVisits: avgPerDay + Math.floor(Math.random() * 20) - 10,
      inpatientAdmissions: Math.floor(Math.random() * 5),
      discharges: Math.floor(Math.random() * 4),
    });
  }

  return data;
}

function generateRevenueData(from: string, to: string): ReportData['revenueData'] {
  const data: ReportData['revenueData'] = [];
  const startDate = new Date(from);
  const endDate = new Date(to);
  const days = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));

  for (let i = 0; i <= days; i++) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + i);
    data.push({
      period: date.toISOString().split('T')[0],
      cash: Math.floor(Math.random() * 500000) + 100000,
      insurance: Math.floor(Math.random() * 300000) + 50000,
      pending: Math.floor(Math.random() * 100000),
    });
  }

  return data;
}
