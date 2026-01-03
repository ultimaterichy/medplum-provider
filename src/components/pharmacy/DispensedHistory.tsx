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
import { formatDate, formatHumanName } from '@medplum/core';
import type { MedicationDispense, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconDownload,
  IconFileSpreadsheet,
  IconFileTypeCsv,
  IconPill,
  IconRefresh,
  IconSearch,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

interface DispenseWithDetails {
  dispense: MedicationDispense;
  patient?: Patient;
  dispenser?: Practitioner;
}

export function DispensedHistory(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [dispenses, setDispenses] = useState<DispenseWithDetails[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const loadDispenses = useCallback(async () => {
    setLoading(true);
    try {
      const allDispenses = await medplum.searchResources('MedicationDispense', {
        status: 'completed',
        _sort: '-whenhandedover',
        _count: '500',
      });

      const filtered = allDispenses.filter((d) => {
        if (!startDate && !endDate) return true;
        const dispenseDate = d.whenHandedOver?.split('T')[0] || '';
        if (startDate && dispenseDate < startDate) return false;
        if (endDate && dispenseDate > endDate) return false;
        return true;
      });

      const dispensesWithDetails: DispenseWithDetails[] = await Promise.all(
        filtered.map(async (dispense) => {
          const patientId = dispense.subject?.reference?.split('/')[1];
          const dispenserId = dispense.performer?.[0]?.actor?.reference?.split('/')[1];

          const [patient, dispenser] = await Promise.all([
            patientId ? medplum.readResource('Patient', patientId).catch(() => undefined) : undefined,
            dispenserId ? medplum.readResource('Practitioner', dispenserId).catch(() => undefined) : undefined,
          ]);

          return { dispense, patient, dispenser };
        })
      );

      setDispenses(dispensesWithDetails);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, startDate, endDate]);

  useEffect(() => {
    loadDispenses();
  }, [loadDispenses]);

  const filteredDispenses = useMemo(() => {
    if (!searchTerm) return dispenses;
    const term = searchTerm.toLowerCase();
    return dispenses.filter((d) => {
      const patientName = d.patient?.name?.[0] ? formatHumanName(d.patient.name[0]).toLowerCase() : '';
      const medName = getMedicationName(d.dispense).toLowerCase();
      const dispenserName = d.dispenser?.name?.[0] ? formatHumanName(d.dispenser.name[0]).toLowerCase() : '';
      return patientName.includes(term) || medName.includes(term) || dispenserName.includes(term);
    });
  }, [dispenses, searchTerm]);

  const exportToCSV = useCallback(() => {
    const headers = ['Date', 'Patient', 'MRN', 'Medication', 'Quantity', 'Unit', 'Batch/Lot', 'Dispensed By'];
    const rows = filteredDispenses.map((d) => [
      d.dispense.whenHandedOver ? formatDate(d.dispense.whenHandedOver) : '',
      d.patient?.name?.[0] ? formatHumanName(d.patient.name[0]) : '',
      d.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value || d.patient?.id?.slice(0, 8) || '',
      getMedicationName(d.dispense),
      d.dispense.quantity?.value?.toString() || '',
      d.dispense.quantity?.unit || '',
      getBatchNumber(d.dispense),
      d.dispenser?.name?.[0] ? formatHumanName(d.dispenser.name[0]) : '',
    ]);

    const csvContent = [headers, ...rows].map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dispensed-medications-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [filteredDispenses]);

  const exportToExcel = useCallback(() => {
    const headers = ['Date', 'Patient', 'MRN', 'Medication', 'Quantity', 'Unit', 'Batch/Lot', 'Dispensed By'];
    const rows = filteredDispenses.map((d) => [
      d.dispense.whenHandedOver ? formatDate(d.dispense.whenHandedOver) : '',
      d.patient?.name?.[0] ? formatHumanName(d.patient.name[0]) : '',
      d.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value || d.patient?.id?.slice(0, 8) || '',
      getMedicationName(d.dispense),
      d.dispense.quantity?.value?.toString() || '',
      d.dispense.quantity?.unit || '',
      getBatchNumber(d.dispense),
      d.dispenser?.name?.[0] ? formatHumanName(d.dispenser.name[0]) : '',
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
    link.download = `dispensed-medications-${new Date().toISOString().split('T')[0]}.xls`;
    link.click();
    URL.revokeObjectURL(url);
  }, [filteredDispenses]);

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
            placeholder="Search patient, medication..."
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
          <Button variant="subtle" leftSection={<IconRefresh size={16} />} onClick={loadDispenses}>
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
          Showing {filteredDispenses.length} dispensed medication{filteredDispenses.length !== 1 ? 's' : ''}
        </Text>
        {(startDate || endDate) && (
          <Badge variant="light">
            {startDate || 'All'} - {endDate || 'Present'}
          </Badge>
        )}
      </Group>

      {filteredDispenses.length === 0 ? (
        <Card withBorder p="xl" ta="center">
          <IconPill size={48} color="gray" style={{ margin: '0 auto' }} />
          <Text c="dimmed" mt="md">
            No dispensed medications found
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
                <Table.Th>Date/Time</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Medication</Table.Th>
                <Table.Th>Qty</Table.Th>
                <Table.Th>Batch/Lot</Table.Th>
                <Table.Th>Dispensed By</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {filteredDispenses.map((item) => (
                <Table.Tr key={item.dispense.id}>
                  <Table.Td>
                    <Text size="sm">
                      {item.dispense.whenHandedOver ? formatDate(item.dispense.whenHandedOver) : '-'}
                    </Text>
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
                    <div>
                      <Text size="sm" fw={500}>
                        {getMedicationName(item.dispense)}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {getMedicationDetails(item.dispense)}
                      </Text>
                    </div>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {item.dispense.quantity?.value} {item.dispense.quantity?.unit || 'units'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c="dimmed">
                      {getBatchNumber(item.dispense) || '-'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {item.dispenser?.name?.[0] ? formatHumanName(item.dispenser.name[0]) : '-'}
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

function getMedicationName(dispense: MedicationDispense): string {
  if (dispense.medicationCodeableConcept) {
    return (
      dispense.medicationCodeableConcept.text || dispense.medicationCodeableConcept.coding?.[0]?.display || 'Unknown'
    );
  }
  if (dispense.medicationReference) {
    return dispense.medicationReference.display || 'Unknown';
  }
  return 'Unknown Medication';
}

function getMedicationDetails(dispense: MedicationDispense): string {
  const dosage = dispense.dosageInstruction?.[0];
  if (!dosage) return '';

  const parts: string[] = [];

  if (dosage.doseAndRate?.[0]?.doseQuantity) {
    const dose = dosage.doseAndRate[0].doseQuantity;
    parts.push(`${dose.value} ${dose.unit || ''}`);
  }

  if (dosage.route?.text || dosage.route?.coding?.[0]?.display) {
    parts.push(dosage.route?.text || dosage.route?.coding?.[0]?.display || '');
  }

  return parts.join(' • ');
}

function getBatchNumber(dispense: MedicationDispense): string {
  const batchExt = dispense.extension?.find((e) => e.url?.includes('batch-number') || e.url?.includes('lot-number'));
  return batchExt?.valueString || '';
}
