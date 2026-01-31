// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Group,
  Menu,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { formatDate, formatHumanName, getDisplayString } from '@medplum/core';
import type { DiagnosticReport, Patient, Practitioner, ServiceRequest } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconDownload,
  IconFileSpreadsheet,
  IconFileTypeCsv,
  IconFlask,
  IconRefresh,
  IconSearch,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

const SERVICE_CATEGORY_SYSTEM = 'https://syntelyx-emr.com/service-category';

interface CompletedLabWithDetails {
  order: ServiceRequest;
  report: DiagnosticReport;
  patient?: Patient;
  validator?: Practitioner;
}

export function LabHistory(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [completedLabs, setCompletedLabs] = useState<CompletedLabWithDetails[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const loadCompletedLabs = useCallback(async () => {
    setLoading(true);
    try {
      const reports = await medplum.searchResources('DiagnosticReport', {
        status: 'final,amended,corrected',
        _sort: '-issued',
        _count: '500',
      });

      const filtered = reports.filter((r) => {
        if (!startDate && !endDate) return true;
        const reportDate = r.issued?.split('T')[0] || '';
        if (startDate && reportDate < startDate) return false;
        if (endDate && reportDate > endDate) return false;
        return true;
      });

      const completedWithDetails: CompletedLabWithDetails[] = await Promise.all(
        filtered.map(async (report) => {
          const orderRef = report.basedOn?.[0]?.reference;
          const patientId = report.subject?.reference?.split('/')[1];
          const validatorId = report.performer?.[0]?.reference?.split('/')[1];

          const [order, patient, validator] = await Promise.all([
            orderRef
              ? medplum
                  .readResource('ServiceRequest', orderRef.split('/')[1])
                  .catch(() => undefined)
              : undefined,
            patientId ? medplum.readResource('Patient', patientId).catch(() => undefined) : undefined,
            validatorId
              ? medplum.readResource('Practitioner', validatorId).catch(() => undefined)
              : undefined,
          ]);

          const isLabOrder = order?.category?.some(
            (c) => c.coding?.some((code) => code.system === SERVICE_CATEGORY_SYSTEM && code.code === 'laboratory')
          );

          return {
            order: order as ServiceRequest,
            report,
            patient,
            validator,
            isLabOrder,
          };
        })
      );

      const labResults = completedWithDetails.filter(
        (item) => item.order && (item as CompletedLabWithDetails & { isLabOrder?: boolean }).isLabOrder !== false
      );

      setCompletedLabs(labResults);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, startDate, endDate]);

  useEffect(() => {
    loadCompletedLabs();
  }, [loadCompletedLabs]);

  const filteredLabs = useMemo(() => {
    if (!searchTerm) return completedLabs;
    const term = searchTerm.toLowerCase();
    return completedLabs.filter((item) => {
      const patientName = item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]).toLowerCase() : '';
      const testName = item.order ? getDisplayString(item.order).toLowerCase() : '';
      const validatorName = item.validator?.name?.[0]
        ? formatHumanName(item.validator.name[0]).toLowerCase()
        : '';
      return patientName.includes(term) || testName.includes(term) || validatorName.includes(term);
    });
  }, [completedLabs, searchTerm]);

  const calculateTat = useCallback((order: ServiceRequest, report: DiagnosticReport): string => {
    if (!order.authoredOn || !report.issued) return '-';
    const ordered = new Date(order.authoredOn).getTime();
    const completed = new Date(report.issued).getTime();
    const diffHours = (completed - ordered) / (1000 * 60 * 60);
    if (diffHours < 1) return `${Math.round(diffHours * 60)}m`;
    if (diffHours < 24) return `${diffHours.toFixed(1)}h`;
    return `${(diffHours / 24).toFixed(1)}d`;
  }, []);

  const exportToCSV = useCallback(() => {
    const headers = [
      'Date Completed',
      'Patient',
      'MRN',
      'Test',
      'Status',
      'Turnaround Time',
      'Validated By',
      'Date Ordered',
    ];
    const rows = filteredLabs.map((item) => [
      item.report.issued ? formatDate(item.report.issued) : '',
      item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : '',
      item.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value || item.patient?.id?.slice(0, 8) || '',
      item.order ? getDisplayString(item.order) : '',
      item.report.status || '',
      calculateTat(item.order, item.report),
      item.validator?.name?.[0] ? formatHumanName(item.validator.name[0]) : '',
      item.order?.authoredOn ? formatDate(item.order.authoredOn) : '',
    ]);

    const csvContent = [headers, ...rows].map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lab-results-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [filteredLabs, calculateTat]);

  const exportToExcel = useCallback(() => {
    const headers = [
      'Date Completed',
      'Patient',
      'MRN',
      'Test',
      'Status',
      'Turnaround Time',
      'Validated By',
      'Date Ordered',
    ];
    const rows = filteredLabs.map((item) => [
      item.report.issued ? formatDate(item.report.issued) : '',
      item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : '',
      item.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value || item.patient?.id?.slice(0, 8) || '',
      item.order ? getDisplayString(item.order) : '',
      item.report.status || '',
      calculateTat(item.order, item.report),
      item.validator?.name?.[0] ? formatHumanName(item.validator.name[0]) : '',
      item.order?.authoredOn ? formatDate(item.order.authoredOn) : '',
    ]);

    let tableHtml = '<table border="1"><thead><tr>';
    headers.forEach((h) => {
      tableHtml += `<th>${h}</th>`;
    });
    tableHtml += '</tr></thead><tbody>';
    rows.forEach((row) => {
      tableHtml += '<tr>';
      row.forEach((cell) => {
        tableHtml += `<td>${cell}</td>`;
      });
      tableHtml += '</tr>';
    });
    tableHtml += '</tbody></table>';

    const blob = new Blob(
      [
        `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
        <head><meta charset="UTF-8"></head><body>${tableHtml}</body></html>`,
      ],
      { type: 'application/vnd.ms-excel' }
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lab-results-${new Date().toISOString().split('T')[0]}.xls`;
    link.click();
    URL.revokeObjectURL(url);
  }, [filteredLabs, calculateTat]);

  const setQuickDateRange = useCallback((days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - days);
    setStartDate(start.toISOString().split('T')[0]);
    setEndDate(end.toISOString().split('T')[0]);
  }, []);

  const clearDateRange = useCallback(() => {
    setStartDate('');
    setEndDate('');
  }, []);

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} height={50} />
        ))}
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Group>
          <TextInput
            placeholder="Search patient, test..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: 220 }}
          />
          <TextInput
            type="date"
            placeholder="Start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            style={{ width: 150 }}
          />
          <TextInput
            type="date"
            placeholder="End date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            style={{ width: 150 }}
          />
          <Menu>
            <Menu.Target>
              <Button variant="light" size="sm">
                Quick
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => setQuickDateRange(0)}>Today</Menu.Item>
              <Menu.Item onClick={() => setQuickDateRange(7)}>Last 7 Days</Menu.Item>
              <Menu.Item onClick={() => setQuickDateRange(30)}>Last 30 Days</Menu.Item>
              <Menu.Item onClick={() => setQuickDateRange(90)}>Last 90 Days</Menu.Item>
              <Menu.Item onClick={clearDateRange}>All Time</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
        <Group>
          <Button variant="subtle" leftSection={<IconRefresh size={16} />} onClick={loadCompletedLabs}>
            Refresh
          </Button>
          <Menu>
            <Menu.Target>
              <Button variant="light" leftSection={<IconDownload size={16} />}>
                Export
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconFileTypeCsv size={16} />} onClick={exportToCSV}>
                Export as CSV
              </Menu.Item>
              <Menu.Item leftSection={<IconFileSpreadsheet size={16} />} onClick={exportToExcel}>
                Export as Excel
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>

      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Showing {filteredLabs.length} completed result{filteredLabs.length !== 1 ? 's' : ''}
        </Text>
        {(startDate || endDate) && (
          <Badge variant="light">
            {startDate || 'All'} - {endDate || 'Present'}
          </Badge>
        )}
      </Group>

      {filteredLabs.length === 0 ? (
        <Card withBorder p="xl" ta="center">
          <IconFlask size={48} color="gray" style={{ margin: '0 auto' }} />
          <Text c="dimmed" mt="md">
            No completed lab results found
          </Text>
          <Text size="sm" c="dimmed">
            Try adjusting your filters or date range
          </Text>
        </Card>
      ) : (
        <Card withBorder p={0}>
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date Completed</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Test</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>TAT</Table.Th>
                <Table.Th>Validated By</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {filteredLabs.map((item) => (
                <Table.Tr key={item.report.id}>
                  <Table.Td>
                    <Text size="sm">{item.report.issued ? formatDate(item.report.issued) : '-'}</Text>
                  </Table.Td>
                  <Table.Td>
                    <div>
                      <Text size="sm" fw={500}>
                        {item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : 'Unknown'}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {item.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value ||
                          item.patient?.id?.slice(0, 8)}
                      </Text>
                    </div>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {item.order ? getDisplayString(item.order) : '-'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge
                      size="sm"
                      color={item.report.status === 'final' ? 'green' : 'blue'}
                      variant="light"
                    >
                      {item.report.status}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c="dimmed">
                      {calculateTat(item.order, item.report)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {item.validator?.name?.[0] ? formatHumanName(item.validator.name[0]) : '-'}
                    </Text>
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
