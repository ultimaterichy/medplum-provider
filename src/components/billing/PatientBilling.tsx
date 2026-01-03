// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Modal,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { formatDate, formatHumanName } from '@medplum/core';
import type { ChargeItem, Encounter, Invoice, Patient, PaymentReconciliation } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCurrencyNaira,
  IconFileInvoice,
  IconPrinter,
  IconSearch,
  IconUser,
} from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

import { DataTable, DataTableColumn } from '../common/DataTable';

interface PatientBillingAccount {
  patient: Patient;
  encounters: Encounter[];
  charges: ChargeItem[];
  invoices: Invoice[];
  totalCharges: number;
  totalPaid: number;
  balance: number;
}

export function PatientBilling(): JSX.Element {
  const medplum = useMedplum();
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<PatientBillingAccount | null>(null);
  const [detailsModalOpened, { open: openDetailsModal, close: closeDetailsModal }] = useDisclosure(false);

  const handleSearch = useCallback(async () => {
    if (!searchTerm.trim()) return;

    setLoading(true);
    try {
      // Search for patients
      const patients = await medplum.searchResources('Patient', {
        name: searchTerm,
        _count: '10',
      });

      if (patients.length === 0) {
        setSelectedAccount(null);
        return;
      }

      // Get first matching patient's billing info
      const patient = patients[0];
      const [encounters, charges, invoices, payments] = await Promise.all([
        medplum.searchResources('Encounter', {
          patient: `Patient/${patient.id}`,
          _sort: '-date',
          _count: '20',
        }),
        medplum.searchResources('ChargeItem', {
          subject: `Patient/${patient.id}`,
          _count: '100',
        }),
        medplum.searchResources('Invoice', {
          subject: `Patient/${patient.id}`,
          _sort: '-date',
          _count: '20',
        }),
        medplum.searchResources('PaymentReconciliation', { _count: '200' }),
      ]);

      // Calculate totals
      const totalCharges = charges.reduce((sum, charge) => {
        return sum + (charge.priceOverride?.value || 0);
      }, 0);

      // Calculate paid from PaymentReconciliation linked to patient's invoices
      const patientInvoiceIds = new Set(invoices.map((inv) => `Invoice/${inv.id}`));
      const patientPayments = payments.filter((p) =>
        p.detail?.some((d) => d.request?.reference && patientInvoiceIds.has(d.request.reference))
      );
      const totalPaid = patientPayments.reduce((sum, p) => sum + (p.paymentAmount?.value || 0), 0);

      setSelectedAccount({
        patient,
        encounters,
        charges,
        invoices,
        totalCharges,
        totalPaid,
        balance: totalCharges - totalPaid,
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [searchTerm, medplum]);

  const encounterColumns: DataTableColumn<Encounter>[] = useMemo(
    () => [
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        render: (encounter: Encounter) => (
          <Text size="sm">
            {encounter.period?.start ? formatDate(encounter.period.start) : '-'}
          </Text>
        ),
      },
      {
        key: 'type',
        label: 'Type',
        sortable: true,
        render: (encounter: Encounter) => (
          <Text size="sm">
            {encounter.class?.display || encounter.class?.code || 'Visit'}
          </Text>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (encounter: Encounter) => (
          <Badge
            size="sm"
            color={encounter.status === 'finished' ? 'green' : 'blue'}
            variant="light"
          >
            {encounter.status}
          </Badge>
        ),
      },
      {
        key: 'charges',
        label: 'Charges',
        render: (encounter: Encounter) => {
          const encounterCharges = selectedAccount?.charges.filter(
            (c) => c.context?.reference === `Encounter/${encounter.id}`
          );
          const chargeTotal = encounterCharges?.reduce(
            (sum, c) => sum + (c.priceOverride?.value || 0),
            0
          );
          return <Text size="sm">₦{(chargeTotal || 0).toLocaleString()}</Text>;
        },
      },
    ],
    [selectedAccount]
  );

  const invoiceColumns: DataTableColumn<Invoice>[] = useMemo(
    () => [
      {
        key: 'invoiceNumber',
        label: 'Invoice #',
        sortable: true,
        render: (invoice: Invoice) => (
          <Text size="sm" fw={500}>
            {invoice.identifier?.[0]?.value || invoice.id?.slice(0, 8)}
          </Text>
        ),
      },
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        render: (invoice: Invoice) => <Text size="sm">{invoice.date ? formatDate(invoice.date) : '-'}</Text>,
      },
      {
        key: 'amount',
        label: 'Amount',
        sortable: true,
        render: (invoice: Invoice) => (
          <Text size="sm" fw={500}>
            ₦{(invoice.totalNet?.value || 0).toLocaleString()}
          </Text>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (invoice: Invoice) => (
          <Badge
            size="sm"
            color={invoice.status === 'balanced' ? 'green' : 'orange'}
            variant="light"
          >
            {invoice.status}
          </Badge>
        ),
      },
    ],
    []
  );

  return (
    <>
      <Stack gap="md">
        <Title order={4}>Patient Billing</Title>

        {/* Search */}
        <Group>
          <TextInput
            placeholder="Search by patient name..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            style={{ flex: 1 }}
          />
          <Button onClick={handleSearch} loading={loading}>
            Search
          </Button>
        </Group>

        {/* Patient Account */}
        {loading ? (
          <Stack gap="sm">
            <Skeleton height={100} />
            <Skeleton height={200} />
          </Stack>
        ) : selectedAccount ? (
          <Stack gap="md">
            {/* Patient Info */}
            <Card withBorder padding="md">
              <Group justify="space-between">
                <Group gap="md">
                  <IconUser size={40} color="var(--mantine-color-blue-6)" />
                  <div>
                    <Text size="lg" fw={600}>
                      {selectedAccount.patient.name?.[0]
                        ? formatHumanName(selectedAccount.patient.name[0])
                        : 'Unknown'}
                    </Text>
                    <Text size="sm" c="dimmed">
                      MRN: {selectedAccount.patient.identifier?.find((i) => i.system?.includes('mrn'))?.value || 
                        selectedAccount.patient.id?.slice(0, 8)}
                    </Text>
                  </div>
                </Group>
                <Button
                  variant="light"
                  leftSection={<IconFileInvoice size={16} />}
                  onClick={openDetailsModal}
                >
                  View Full Statement
                </Button>
              </Group>
            </Card>

            {/* Account Summary */}
            <Card withBorder padding="md">
              <Title order={5} mb="md">Account Summary</Title>
              <Group grow>
                <Card withBorder padding="sm" bg="blue.0">
                  <Text size="xs" c="dimmed">Total Charges</Text>
                  <Text size="lg" fw={700}>₦{selectedAccount.totalCharges.toLocaleString()}</Text>
                </Card>
                <Card withBorder padding="sm" bg="green.0">
                  <Text size="xs" c="dimmed">Total Paid</Text>
                  <Text size="lg" fw={700} c="green">₦{selectedAccount.totalPaid.toLocaleString()}</Text>
                </Card>
                <Card withBorder padding="sm" bg={selectedAccount.balance > 0 ? 'orange.0' : 'green.0'}>
                  <Text size="xs" c="dimmed">Balance Due</Text>
                  <Text size="lg" fw={700} c={selectedAccount.balance > 0 ? 'orange' : 'green'}>
                    ₦{selectedAccount.balance.toLocaleString()}
                  </Text>
                </Card>
              </Group>
            </Card>

            {/* Recent Encounters */}
            <Card withBorder padding="md">
              <Title order={5} mb="md">
                Recent Encounters
              </Title>
              <DataTable
                data={selectedAccount.encounters}
                columns={encounterColumns}
                keyExtractor={(item) => item.id!}
                loading={false}
                emptyMessage="No encounters found"
                showFiltersToggle={false}
              />
            </Card>

            {/* Recent Invoices */}
            <Card withBorder padding="md">
              <Title order={5} mb="md">
                Recent Invoices
              </Title>
              <DataTable
                data={selectedAccount.invoices}
                columns={invoiceColumns}
                keyExtractor={(item) => item.id!}
                loading={false}
                emptyMessage="No invoices found"
                showFiltersToggle={false}
              />
            </Card>
          </Stack>
        ) : (
          <Card withBorder padding="xl">
            <Stack align="center" gap="sm">
              <IconCurrencyNaira size={48} color="var(--mantine-color-gray-5)" />
              <Text c="dimmed">Search for a patient to view billing information</Text>
            </Stack>
          </Card>
        )}
      </Stack>

      {/* Full Statement Modal */}
      <Modal
        opened={detailsModalOpened}
        onClose={closeDetailsModal}
        title="Patient Statement"
        size="xl"
      >
        {selectedAccount && (
          <Stack gap="md">
            <Card withBorder padding="sm" bg="gray.0">
              <Group justify="space-between">
                <div>
                  <Text fw={600}>
                    {selectedAccount.patient.name?.[0]
                      ? formatHumanName(selectedAccount.patient.name[0])
                      : 'Unknown'}
                  </Text>
                  <Text size="sm" c="dimmed">
                    Statement Date: {formatDate(new Date().toISOString())}
                  </Text>
                </div>
                <Button
                  variant="light"
                  leftSection={<IconPrinter size={16} />}
                >
                  Print Statement
                </Button>
              </Group>
            </Card>

            <Divider label="All Charges" labelPosition="left" />

            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Date</Table.Th>
                  <Table.Th>Description</Table.Th>
                  <Table.Th>Amount</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {selectedAccount.charges.map((charge) => (
                  <Table.Tr key={charge.id}>
                    <Table.Td>
                      {charge.occurrenceDateTime
                        ? formatDate(charge.occurrenceDateTime)
                        : '-'}
                    </Table.Td>
                    <Table.Td>
                      {charge.code?.text || charge.code?.coding?.[0]?.display || 'Service'}
                    </Table.Td>
                    <Table.Td>₦{(charge.priceOverride?.value || 0).toLocaleString()}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>

            <Card withBorder padding="sm">
              <Group justify="space-between">
                <Text fw={600}>Total Due</Text>
                <Text fw={700} size="lg">₦{selectedAccount.balance.toLocaleString()}</Text>
              </Group>
            </Card>
          </Stack>
        )}
      </Modal>
    </>
  );
}
