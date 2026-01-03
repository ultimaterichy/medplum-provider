// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Checkbox,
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
import { notifications } from '@mantine/notifications';
import { createReference, formatDate, formatHumanName } from '@medplum/core';
import type { ChargeItem, Invoice, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconFileInvoice, IconReceipt, IconSearch } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

interface UnbilledCharge {
  id: string;
  chargeItem: ChargeItem;
  patient?: Patient;
  serviceName: string;
  quantity: number;
  totalPrice: number;
  date: string;
  type: 'medication' | 'lab' | 'imaging' | 'service';
}

export interface OrderToBillingProps {
  readonly onUpdate?: () => void;
}

export function OrderToBilling(props: OrderToBillingProps): JSX.Element {
  const { onUpdate } = props;
  const medplum = useMedplum();

  const [loading, setLoading] = useState(true);
  const [unbilledCharges, setUnbilledCharges] = useState<UnbilledCharge[]>([]);
  const [selectedCharges, setSelectedCharges] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [processing, setProcessing] = useState(false);
  const [confirmModalOpened, { open: openConfirmModal, close: closeConfirmModal }] = useDisclosure(false);

  const loadUnbilledCharges = useCallback(async () => {
    setLoading(true);
    try {
      const allChargeItems = await medplum.searchResources('ChargeItem', {
        _sort: '-_lastUpdated',
        _count: '200',
      });

      const billableCharges = allChargeItems.filter((c) => c.status === 'billable');

      const charges: UnbilledCharge[] = await Promise.all(
        billableCharges.map(async (chargeItem) => {
          const patientId = chargeItem.subject?.reference?.split('/')[1];
          const patient = patientId
            ? await medplum.readResource('Patient', patientId).catch(() => undefined)
            : undefined;

          const serviceName = chargeItem.code?.text || chargeItem.code?.coding?.[0]?.display || 'Service';

          const supportingRef = chargeItem.supportingInformation?.[0]?.reference || '';
          let type: 'medication' | 'lab' | 'imaging' | 'service' = 'service';
          if (supportingRef.startsWith('MedicationRequest/')) {
            type = 'medication';
          } else if (supportingRef.startsWith('ServiceRequest/')) {
            type = 'service';
          }

          return {
            id: chargeItem.id!,
            chargeItem,
            patient,
            serviceName,
            quantity: chargeItem.quantity?.value || 1,
            totalPrice: chargeItem.priceOverride?.value || 0,
            date: chargeItem.occurrenceDateTime || '',
            type,
          };
        })
      );

      setUnbilledCharges(charges);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadUnbilledCharges();
  }, [loadUnbilledCharges]);

  const filteredCharges = useMemo(() => {
    if (!searchTerm) return unbilledCharges;
    const term = searchTerm.toLowerCase();
    return unbilledCharges.filter(
      (charge) =>
        charge.serviceName.toLowerCase().includes(term) ||
        charge.patient?.name?.[0]?.family?.toLowerCase().includes(term) ||
        charge.patient?.name?.[0]?.given?.[0]?.toLowerCase().includes(term)
    );
  }, [unbilledCharges, searchTerm]);

  const selectedTotal = useMemo(() => {
    return filteredCharges
      .filter((c) => selectedCharges.has(c.id))
      .reduce((sum, c) => sum + c.totalPrice, 0);
  }, [filteredCharges, selectedCharges]);

  const handleSelectAll = useCallback(() => {
    if (selectedCharges.size === filteredCharges.length) {
      setSelectedCharges(new Set());
    } else {
      setSelectedCharges(new Set(filteredCharges.map((c) => c.id)));
    }
  }, [filteredCharges, selectedCharges.size]);

  const handleToggleCharge = useCallback((chargeId: string) => {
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

  const generateInvoiceNumber = useCallback(() => {
    const date = new Date();
    const dateStr = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `INV-${dateStr}-${random}`;
  }, []);

  const handleGenerateInvoice = useCallback(async () => {
    if (selectedCharges.size === 0) return;

    setProcessing(true);
    try {
      const profile = medplum.getProfile();
      const chargesToProcess = filteredCharges.filter((c) => selectedCharges.has(c.id));

      const chargesByPatient = new Map<string, UnbilledCharge[]>();
      for (const charge of chargesToProcess) {
        const patientId = charge.patient?.id || 'unknown';
        const existing = chargesByPatient.get(patientId) || [];
        existing.push(charge);
        chargesByPatient.set(patientId, existing);
      }

      let invoicesCreated = 0;

      for (const [patientId, patientCharges] of chargesByPatient) {
        if (patientId === 'unknown') continue;

        const patient = patientCharges[0].patient;
        if (!patient) continue;

        const invoiceNumber = generateInvoiceNumber();
        const totalAmount = patientCharges.reduce((sum, c) => sum + c.totalPrice, 0);

        const invoice: Invoice = {
          resourceType: 'Invoice',
          status: 'issued',
          identifier: [
            {
              system: 'https://nigeria-emr.com/invoice-number',
              value: invoiceNumber,
            },
          ],
          subject: createReference(patient),
          date: new Date().toISOString(),
          participant: profile
            ? [{ actor: createReference(profile as Practitioner) }]
            : undefined,
          lineItem: patientCharges.map((charge) => ({
            chargeItemReference: createReference(charge.chargeItem),
            priceComponent: [
              {
                type: 'base',
                amount: charge.chargeItem.priceOverride,
              },
            ],
          })),
          totalNet: {
            value: totalAmount,
            currency: 'NGN',
          },
          totalGross: {
            value: totalAmount,
            currency: 'NGN',
          },
        };

        await medplum.createResource(invoice);

        for (const charge of patientCharges) {
          await medplum.updateResource({
            ...charge.chargeItem,
            status: 'billed',
          });
        }

        invoicesCreated++;
      }

      notifications.show({
        title: 'Invoices Generated',
        message: `${invoicesCreated} invoice(s) created for ₦${selectedTotal.toLocaleString()}`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      setSelectedCharges(new Set());
      closeConfirmModal();
      loadUnbilledCharges();
      onUpdate?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedCharges, filteredCharges, selectedTotal, medplum, generateInvoiceNumber, closeConfirmModal, loadUnbilledCharges, onUpdate]);

  const getTypeBadgeColor = (type: string): string => {
    switch (type) {
      case 'medication':
        return 'grape';
      case 'lab':
        return 'blue';
      case 'imaging':
        return 'orange';
      default:
        return 'gray';
    }
  };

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
        <Group justify="space-between">
          <Title order={4}>Unbilled Charges</Title>
          <Badge size="lg" variant="light">
            {unbilledCharges.length} charge{unbilledCharges.length !== 1 ? 's' : ''} awaiting invoice
          </Badge>
        </Group>

        <Group>
          <TextInput
            placeholder="Search by patient or service..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <Button
            leftSection={<IconReceipt size={16} />}
            disabled={selectedCharges.size === 0}
            onClick={openConfirmModal}
          >
            Generate Invoice ({selectedCharges.size})
          </Button>
        </Group>

        {filteredCharges.length === 0 ? (
          <Card withBorder p="xl" ta="center">
            <IconFileInvoice size={48} color="gray" style={{ margin: '0 auto' }} />
            <Text c="dimmed" mt="md">
              No unbilled charges
            </Text>
            <Text size="sm" c="dimmed">
              Charges will appear here when orders are placed
            </Text>
          </Card>
        ) : (
          <Card withBorder p={0}>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={40}>
                    <Checkbox
                      checked={selectedCharges.size === filteredCharges.length && filteredCharges.length > 0}
                      indeterminate={selectedCharges.size > 0 && selectedCharges.size < filteredCharges.length}
                      onChange={handleSelectAll}
                    />
                  </Table.Th>
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Service/Item</Table.Th>
                  <Table.Th>Type</Table.Th>
                  <Table.Th>Qty</Table.Th>
                  <Table.Th>Amount</Table.Th>
                  <Table.Th>Date</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filteredCharges.map((charge) => (
                  <Table.Tr
                    key={charge.id}
                    bg={selectedCharges.has(charge.id) ? 'blue.0' : undefined}
                    style={{ cursor: 'pointer' }}
                    onClick={() => handleToggleCharge(charge.id)}
                  >
                    <Table.Td onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedCharges.has(charge.id)}
                        onChange={() => handleToggleCharge(charge.id)}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {charge.patient?.name?.[0] ? formatHumanName(charge.patient.name[0]) : 'Unknown'}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{charge.serviceName}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge size="sm" color={getTypeBadgeColor(charge.type)} variant="light">
                        {charge.type}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{charge.quantity}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {charge.totalPrice > 0 ? `₦${charge.totalPrice.toLocaleString()}` : '-'}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {charge.date ? formatDate(charge.date) : '-'}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        )}

        {selectedCharges.size > 0 && (
          <Card withBorder bg="blue.0" p="sm">
            <Group justify="space-between">
              <Text fw={500}>
                {selectedCharges.size} charge{selectedCharges.size !== 1 ? 's' : ''} selected
              </Text>
              <Text fw={700} size="lg">
                Total: ₦{selectedTotal.toLocaleString()}
              </Text>
            </Group>
          </Card>
        )}
      </Stack>

      <Modal opened={confirmModalOpened} onClose={closeConfirmModal} title="Generate Invoice" centered>
        <Stack gap="md">
          <Text>
            Create invoice(s) for {selectedCharges.size} charge{selectedCharges.size !== 1 ? 's' : ''}.
          </Text>
          <Text size="sm" c="dimmed">
            Charges will be grouped by patient - one invoice per patient.
          </Text>
          <Card withBorder p="sm">
            <Group justify="space-between">
              <Text>Total Amount:</Text>
              <Text fw={700} size="xl" c="blue">
                ₦{selectedTotal.toLocaleString()}
              </Text>
            </Group>
          </Card>
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeConfirmModal}>
              Cancel
            </Button>
            <Button onClick={handleGenerateInvoice} loading={processing}>
              Generate Invoice
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
