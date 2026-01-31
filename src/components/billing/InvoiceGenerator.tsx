// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NativeSelect,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatDate, formatHumanName } from '@medplum/core';
import type { ChargeItem, Invoice, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconFileInvoice,
  IconPlus,
  IconPrinter,
  IconSearch,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

import { DataTable, DataTableColumn } from '../common/DataTable';

export interface InvoiceGeneratorProps {
  readonly onUpdate?: () => void;
}

interface InvoiceWithDetails {
  invoice: Invoice;
  patient?: Patient;
  lineItems: ChargeItem[];
}

export function InvoiceGenerator(props: InvoiceGeneratorProps): JSX.Element {
  const { onUpdate } = props;
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState<InvoiceWithDetails[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [createModalOpened, { open: openCreateModal, close: closeCreateModal }] = useDisclosure(false);
  const [processing, setProcessing] = useState(false);

  // Create invoice form state
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [patientResults, setPatientResults] = useState<Patient[]>([]);
  const [unbilledCharges, setUnbilledCharges] = useState<ChargeItem[]>([]);
  const [selectedCharges, setSelectedCharges] = useState<Set<string>>(new Set());

  // Load invoices
  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const invoiceList = await medplum.searchResources('Invoice', {
        _sort: '-date',
        _count: '100',
      });

      const invoicesWithDetails: InvoiceWithDetails[] = await Promise.all(
        invoiceList.map(async (invoice) => {
          const patientId = invoice.subject?.reference?.split('/')[1];
          const patient = patientId
            ? await medplum.readResource('Patient', patientId).catch(() => undefined)
            : undefined;

          // Get line items (ChargeItems)
          const lineItems: ChargeItem[] = [];
          if (invoice.lineItem) {
            for (const item of invoice.lineItem) {
              const chargeRef = item.chargeItemReference?.reference;
              if (chargeRef) {
                const chargeId = chargeRef.split('/')[1];
                const charge = await medplum.readResource('ChargeItem', chargeId).catch(() => undefined);
                if (charge) lineItems.push(charge);
              }
            }
          }

          return { invoice, patient, lineItems };
        })
      );

      setInvoices(invoicesWithDetails);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  // Filter invoices
  const filteredInvoices = useMemo(() => {
    let filtered = invoices;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((inv) => {
        const patientName = inv.patient?.name?.[0]
          ? formatHumanName(inv.patient.name[0]).toLowerCase()
          : '';
        const invoiceNum = (inv.invoice.identifier?.[0]?.value || '').toLowerCase();
        return patientName.includes(term) || invoiceNum.includes(term);
      });
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter((inv) => inv.invoice.status === statusFilter);
    }

    return filtered;
  }, [invoices, searchTerm, statusFilter]);

  // Search patients
  const handlePatientSearch = useCallback(async (term: string) => {
    setPatientSearch(term);
    if (term.length < 2) {
      setPatientResults([]);
      return;
    }

    try {
      const patients = await medplum.searchResources('Patient', {
        name: term,
        _count: '5',
      });
      setPatientResults(patients);
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum]);

  // Select patient and load unbilled charges
  const handleSelectPatient = useCallback(async (patient: Patient) => {
    setSelectedPatient(patient);
    setPatientResults([]);
    setPatientSearch(patient.name?.[0] ? formatHumanName(patient.name[0]) : '');

    try {
      // ChargeItem doesn't support status search param - filter client-side
      const allCharges = await medplum.searchResources('ChargeItem', {
        subject: `Patient/${patient.id}`,
        _count: '100',
      });
      const charges = allCharges.filter((c) => c.status === 'billable');
      setUnbilledCharges(charges);
      setSelectedCharges(new Set(charges.map((c) => c.id!)));
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum]);

  // Toggle charge selection
  const toggleChargeSelection = useCallback((chargeId: string) => {
    setSelectedCharges((prev) => {
      const next = new Set(prev);
      if (next.has(chargeId)) {
        next.delete(chargeId);
      } else {
        next.add(chargeId);
      }
      return next;
    });
  }, []);

  // Calculate total
  const invoiceTotal = useMemo(() => {
    return unbilledCharges
      .filter((c) => selectedCharges.has(c.id!))
      .reduce((sum, c) => sum + (c.priceOverride?.value || 0), 0);
  }, [unbilledCharges, selectedCharges]);

  // Generate invoice number
  const generateInvoiceNumber = useCallback(() => {
    const date = new Date();
    const dateStr = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `INV-${dateStr}-${random}`;
  }, []);

  // Create invoice
  const handleCreateInvoice = useCallback(async () => {
    if (!selectedPatient || selectedCharges.size === 0) {
      notifications.show({
        title: 'Missing Information',
        message: 'Please select a patient and at least one charge',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const now = new Date().toISOString();
      const invoiceNumber = generateInvoiceNumber();
      const chargesToBill = unbilledCharges.filter((c) => selectedCharges.has(c.id!));

      const invoice: Invoice = {
        resourceType: 'Invoice',
        status: 'issued',
        identifier: [
          {
            system: 'https://syntelyx-emr.com/invoice-number',
            value: invoiceNumber,
          },
        ],
        subject: createReference(selectedPatient),
        date: now,
        lineItem: chargesToBill.map((charge) => ({
          chargeItemReference: createReference(charge),
          priceComponent: [
            {
              type: 'base',
              amount: charge.priceOverride,
            },
          ],
        })),
        totalNet: {
          value: invoiceTotal,
          currency: 'NGN',
        },
        totalGross: {
          value: invoiceTotal,
          currency: 'NGN',
        },
      };

      await medplum.createResource(invoice);

      // Update charge items status to billed
      for (const charge of chargesToBill) {
        await medplum.updateResource({
          ...charge,
          status: 'billed',
        });
      }

      notifications.show({
        title: 'Invoice Created',
        message: `Invoice ${invoiceNumber} has been generated`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeCreateModal();
      loadInvoices();
      onUpdate?.();

      // Reset form
      setSelectedPatient(null);
      setUnbilledCharges([]);
      setSelectedCharges(new Set());
      setPatientSearch('');
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedPatient, selectedCharges, unbilledCharges, invoiceTotal, generateInvoiceNumber, medplum, closeCreateModal, loadInvoices, onUpdate]);

  const handlePrintInvoice = useCallback((invoiceData: InvoiceWithDetails) => {
    const invoiceNumber = invoiceData.invoice.identifier?.[0]?.value || invoiceData.invoice.id?.slice(0, 8) || 'N/A';
    const patientName = invoiceData.patient?.name?.[0] ? formatHumanName(invoiceData.patient.name[0]) : 'Unknown';
    const invoiceDate = invoiceData.invoice.date ? formatDate(invoiceData.invoice.date) : '-';
    const totalAmount = invoiceData.invoice.totalNet?.value || 0;
    const status = invoiceData.invoice.status === 'balanced' ? 'PAID' : 'UNPAID';

    const lineItemsHtml = invoiceData.lineItems
      .map((item, index) => {
        const description = item.code?.text || item.code?.coding?.[0]?.display || 'Service';
        const amount = item.priceOverride?.value || 0;
        const qty = item.quantity?.value || 1;
        return `
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${index + 1}</td>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${description}</td>
            <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${qty}</td>
            <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">₦${amount.toLocaleString()}</td>
          </tr>
        `;
      })
      .join('');

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Invoice ${invoiceNumber}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 0; padding: 20px; color: #333; }
          .header { display: flex; justify-content: space-between; align-items: start; margin-bottom: 30px; }
          .logo { font-size: 24px; font-weight: bold; color: #228be6; }
          .invoice-title { font-size: 28px; color: #666; }
          .invoice-meta { text-align: right; }
          .invoice-meta p { margin: 4px 0; }
          .status { display: inline-block; padding: 4px 12px; border-radius: 4px; font-weight: bold; }
          .status.paid { background: #d3f9d8; color: #2b8a3e; }
          .status.unpaid { background: #ffe8cc; color: #d9480f; }
          .patient-info { background: #f8f9fa; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
          .patient-info h3 { margin: 0 0 10px 0; font-size: 14px; color: #666; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
          th { background: #228be6; color: white; padding: 10px; text-align: left; }
          th:nth-child(3), th:nth-child(4) { text-align: center; }
          th:last-child { text-align: right; }
          .total-row { background: #f8f9fa; }
          .total-row td { padding: 12px 8px; font-weight: bold; font-size: 16px; }
          .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #eee; text-align: center; color: #666; font-size: 12px; }
          @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="logo">Medical Center</div>
            <p style="margin: 5px 0; color: #666;">Healthcare Services</p>
          </div>
          <div class="invoice-meta">
            <div class="invoice-title">INVOICE</div>
            <p><strong>Invoice #:</strong> ${invoiceNumber}</p>
            <p><strong>Date:</strong> ${invoiceDate}</p>
            <p><span class="status ${status.toLowerCase()}">${status}</span></p>
          </div>
        </div>

        <div class="patient-info">
          <h3>BILL TO</h3>
          <p style="margin: 0; font-size: 16px; font-weight: 500;">${patientName}</p>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 50px;">#</th>
              <th>Description</th>
              <th style="width: 80px;">Qty</th>
              <th style="width: 120px;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${lineItemsHtml || '<tr><td colspan="4" style="padding: 20px; text-align: center; color: #666;">No line items</td></tr>'}
            <tr class="total-row">
              <td colspan="3" style="text-align: right; padding-right: 20px;">TOTAL:</td>
              <td style="text-align: right;">₦${totalAmount.toLocaleString()}</td>
            </tr>
          </tbody>
        </table>

        <div class="footer">
          <p>Thank you for choosing our services</p>
          <p>Generated on ${new Date().toLocaleString()}</p>
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.onload = () => {
        printWindow.print();
      };
    }
  }, []);

  const columns: DataTableColumn<InvoiceWithDetails>[] = useMemo(
    () => [
      {
        key: 'invoiceNumber',
        label: 'Invoice #',
        sortable: true,
        render: (item: InvoiceWithDetails) => (
          <Text size="sm" fw={500}>
            {item.invoice.identifier?.[0]?.value || item.invoice.id?.slice(0, 8)}
          </Text>
        ),
      },
      {
        key: 'patient',
        label: 'Patient',
        sortable: true,
        render: (item: InvoiceWithDetails) => (
          <Text size="sm">
            {item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : 'Unknown'}
          </Text>
        ),
      },
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        render: (item: InvoiceWithDetails) => <Text size="sm">{item.invoice.date ? formatDate(item.invoice.date) : '-'}</Text>,
      },
      {
        key: 'items',
        label: 'Items',
        render: (item: InvoiceWithDetails) => <Text size="sm">{item.invoice.lineItem?.length || 0}</Text>,
      },
      {
        key: 'amount',
        label: 'Amount',
        sortable: true,
        render: (item: InvoiceWithDetails) => (
          <Text size="sm" fw={500}>
            ₦{(item.invoice.totalNet?.value || 0).toLocaleString()}
          </Text>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (item: InvoiceWithDetails) => (
          <Badge
            size="sm"
            color={
              item.invoice.status === 'balanced'
                ? 'green'
                : item.invoice.status === 'issued'
                  ? 'blue'
                  : 'gray'
            }
            variant="light"
          >
            {item.invoice.status === 'balanced' ? 'Paid' : item.invoice.status}
          </Badge>
        ),
      },
    ],
    []
  );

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
    <>
      <Stack gap="md">
        <Title order={4}>Invoices</Title>

        {/* Filters */}
        <Group>
          <TextInput
            placeholder="Search by patient or invoice #..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            data={[
              { value: 'all', label: 'All Status' },
              { value: 'issued', label: 'Issued' },
              { value: 'balanced', label: 'Paid' },
              { value: 'cancelled', label: 'Cancelled' },
            ]}
            style={{ width: 150 }}
          />
        </Group>

        {/* Invoices Table */}
        <DataTable
          data={filteredInvoices}
          columns={columns}
          keyExtractor={(item) => item.invoice.id!}
          loading={loading}
          onNewClick={openCreateModal}
          newButtonLabel="Create Invoice"
          onRefresh={loadInvoices}
          emptyMessage="No invoices found"
          renderRowActions={(item) => (
            <Tooltip label="Print">
              <ActionIcon variant="light" onClick={() => handlePrintInvoice(item)}>
                <IconPrinter size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        />
      </Stack>

      {/* Create Invoice Modal */}
      <Modal
        opened={createModalOpened}
        onClose={closeCreateModal}
        title="Create Invoice"
        size="lg"
      >
        <Stack gap="md">
          {/* Patient Search */}
          <div style={{ position: 'relative' }}>
            <TextInput
              label="Patient"
              placeholder="Search patient..."
              value={patientSearch}
              onChange={(e) => handlePatientSearch(e.target.value)}
              required
            />
            {patientResults.length > 0 && (
              <Card
                withBorder
                padding="xs"
                style={{
                  position: 'absolute',
                  zIndex: 100,
                  width: '100%',
                  maxHeight: 200,
                  overflowY: 'auto',
                }}
              >
                {patientResults.map((patient) => (
                  <Button
                    key={patient.id}
                    variant="subtle"
                    fullWidth
                    justify="flex-start"
                    onClick={() => handleSelectPatient(patient)}
                  >
                    {patient.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown'}
                  </Button>
                ))}
              </Card>
            )}
          </div>

          {/* Unbilled Charges */}
          {selectedPatient && (
            <>
              <Text fw={500}>Unbilled Charges</Text>
              {unbilledCharges.length === 0 ? (
                <Text c="dimmed" ta="center" py="md">
                  No unbilled charges for this patient
                </Text>
              ) : (
                <Table>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th w={40}></Table.Th>
                      <Table.Th>Service</Table.Th>
                      <Table.Th>Date</Table.Th>
                      <Table.Th>Amount</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {unbilledCharges.map((charge) => (
                      <Table.Tr
                        key={charge.id}
                        onClick={() => toggleChargeSelection(charge.id!)}
                        style={{ cursor: 'pointer' }}
                        bg={selectedCharges.has(charge.id!) ? 'blue.0' : undefined}
                      >
                        <Table.Td>
                          <input
                            type="checkbox"
                            checked={selectedCharges.has(charge.id!)}
                            onChange={() => toggleChargeSelection(charge.id!)}
                          />
                        </Table.Td>
                        <Table.Td>
                          {charge.code?.text || charge.code?.coding?.[0]?.display || 'Service'}
                        </Table.Td>
                        <Table.Td>
                          {charge.occurrenceDateTime
                            ? formatDate(charge.occurrenceDateTime)
                            : '-'}
                        </Table.Td>
                        <Table.Td>₦{(charge.priceOverride?.value || 0).toLocaleString()}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              )}

              <Card withBorder padding="sm" bg="blue.0">
                <Group justify="space-between">
                  <Text fw={500}>Invoice Total ({selectedCharges.size} items):</Text>
                  <Text size="lg" fw={700}>₦{invoiceTotal.toLocaleString()}</Text>
                </Group>
              </Card>
            </>
          )}

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeCreateModal}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateInvoice}
              loading={processing}
              disabled={selectedCharges.size === 0}
            >
              Generate Invoice
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
