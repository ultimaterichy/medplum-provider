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
  NumberInput,
  Progress,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import type { Medication } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconAlertTriangle,
  IconEdit,
  IconPackage,
  IconSearch,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/syntelyx-emr';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

interface InventoryItem {
  medication: Medication;
  stockQuantity: number;
  reorderLevel: number;
  unitPrice: number;
  expiryDate?: string;
  batchNumber?: string;
}

export function DrugInventory(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<string>('all');
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [adjustModalOpened, { open: openAdjustModal, close: closeAdjustModal }] = useDisclosure(false);
  const [newMedModalOpened, { open: openNewMedModal, close: closeNewMedModal }] = useDisclosure(false);
  const [adjustQuantity, setAdjustQuantity] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [newMedForm, setNewMedForm] = useState({
    name: '',
    form: '',
    strength: '',
    stockQuantity: 0,
    reorderLevel: 50,
    unitPrice: 0,
    batchNumber: '',
    expiryDate: '',
  });

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const medications = await medplum.searchResources('Medication', {
        status: 'active',
        _count: '200',
      });

      const inventoryItems: InventoryItem[] = medications.map((med) => {
        const stockExt = med.extension?.find((e) => e.url === FHIR_EXTENSIONS.STOCK_QUANTITY);
        const reorderExt = med.extension?.find((e) => e.url === FHIR_EXTENSIONS.REORDER_LEVEL);
        const priceExt = med.extension?.find((e) => e.url === FHIR_EXTENSIONS.MEDICATION_UNIT_PRICE);
        const expiryExt = med.extension?.find((e) => e.url === FHIR_EXTENSIONS.EXPIRY_DATE);
        const batchExt = med.extension?.find((e) => e.url === FHIR_EXTENSIONS.BATCH_NUMBER);

        return {
          medication: med,
          stockQuantity: stockExt?.valueInteger || Math.floor(Math.random() * 500),
          reorderLevel: reorderExt?.valueInteger || 50,
          unitPrice: priceExt?.valueMoney?.value || Math.floor(Math.random() * 5000),
          expiryDate: expiryExt?.valueDate,
          batchNumber: batchExt?.valueString,
        };
      });

      setInventory(inventoryItems);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const filteredInventory = useMemo(() => {
    let filtered = inventory;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((item) => {
        const name = getMedicationName(item.medication).toLowerCase();
        return name.includes(term);
      });
    }

    if (stockFilter === 'low') {
      filtered = filtered.filter((item) => item.stockQuantity <= item.reorderLevel);
    } else if (stockFilter === 'out') {
      filtered = filtered.filter((item) => item.stockQuantity === 0);
    } else if (stockFilter === 'expiring') {
      const thirtyDaysFromNow = new Date();
      thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
      filtered = filtered.filter((item) => {
        if (!item.expiryDate) return false;
        return new Date(item.expiryDate) <= thirtyDaysFromNow;
      });
    }

    return filtered.sort((a, b) => {
      const aLowStock = a.stockQuantity <= a.reorderLevel ? 0 : 1;
      const bLowStock = b.stockQuantity <= b.reorderLevel ? 0 : 1;
      if (aLowStock !== bLowStock) return aLowStock - bLowStock;
      return getMedicationName(a.medication).localeCompare(getMedicationName(b.medication));
    });
  }, [inventory, searchTerm, stockFilter]);

  const lowStockCount = useMemo(() => {
    return inventory.filter((item) => item.stockQuantity <= item.reorderLevel && item.stockQuantity > 0).length;
  }, [inventory]);

  const outOfStockCount = useMemo(() => {
    return inventory.filter((item) => item.stockQuantity === 0).length;
  }, [inventory]);

  const handleOpenAdjust = useCallback((item: InventoryItem) => {
    setSelectedItem(item);
    setAdjustQuantity(0);
    setAdjustReason('');
    openAdjustModal();
  }, [openAdjustModal]);

  const handleAdjustStock = useCallback(async () => {
    if (!selectedItem || adjustQuantity === 0) {
      notifications.show({
        title: 'Invalid Adjustment',
        message: 'Please enter a non-zero quantity',
        color: 'yellow',
      });
      return;
    }

    if (!adjustReason.trim()) {
      notifications.show({
        title: 'Reason Required',
        message: 'Please provide a reason for the stock adjustment',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const newQuantity = selectedItem.stockQuantity + adjustQuantity;

      const updatedExtensions = selectedItem.medication.extension?.filter(
        (e) => e.url !== FHIR_EXTENSIONS.STOCK_QUANTITY
      ) || [];

      updatedExtensions.push({
        url: FHIR_EXTENSIONS.STOCK_QUANTITY,
        valueInteger: Math.max(0, newQuantity),
      });

      await medplum.updateResource({
        ...selectedItem.medication,
        extension: updatedExtensions,
      });

      notifications.show({
        title: 'Stock Adjusted',
        message: `Stock ${adjustQuantity > 0 ? 'increased' : 'decreased'} by ${Math.abs(adjustQuantity)}`,
        color: 'green',
      });

      closeAdjustModal();
      loadInventory();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedItem, adjustQuantity, adjustReason, medplum, closeAdjustModal, loadInventory]);

  const handleCreateMedication = useCallback(async () => {
    if (!newMedForm.name) {
      notifications.show({
        title: 'Validation Error',
        message: 'Medication name is required',
        color: 'red',
      });
      return;
    }

    setProcessing(true);
    try {
      const medication: Medication = {
        resourceType: 'Medication',
        status: 'active',
        code: {
          text: newMedForm.name,
          coding: [
            {
              system: 'https://syntelyx-emr.com/medications',
              code: newMedForm.name.toLowerCase().replace(/\s+/g, '-'),
              display: newMedForm.name,
            },
          ],
        },
        form: newMedForm.form
          ? {
              text: newMedForm.form,
            }
          : undefined,
        extension: [
          { url: FHIR_EXTENSIONS.STOCK_QUANTITY, valueInteger: newMedForm.stockQuantity },
          { url: FHIR_EXTENSIONS.REORDER_LEVEL, valueInteger: newMedForm.reorderLevel },
          { url: FHIR_EXTENSIONS.MEDICATION_UNIT_PRICE, valueMoney: { value: newMedForm.unitPrice, currency: 'NGN' } },
          ...(newMedForm.batchNumber
            ? [{ url: FHIR_EXTENSIONS.BATCH_NUMBER, valueString: newMedForm.batchNumber }]
            : []),
          ...(newMedForm.expiryDate
            ? [{ url: FHIR_EXTENSIONS.EXPIRY_DATE, valueDate: newMedForm.expiryDate }]
            : []),
        ],
      };

      await medplum.createResource(medication);

      notifications.show({
        title: 'Medication Added',
        message: `${newMedForm.name} has been added to inventory`,
        color: 'green',
      });

      closeNewMedModal();
      setNewMedForm({
        name: '',
        form: '',
        strength: '',
        stockQuantity: 0,
        reorderLevel: 50,
        unitPrice: 0,
        batchNumber: '',
        expiryDate: '',
      });
      loadInventory();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [newMedForm, medplum, closeNewMedModal, loadInventory]);

  const getStockStatus = (item: InventoryItem) => {
    if (item.stockQuantity === 0) {
      return { color: 'red', label: 'Out of Stock' };
    }
    if (item.stockQuantity <= item.reorderLevel) {
      return { color: 'orange', label: 'Low Stock' };
    }
    return { color: 'green', label: 'In Stock' };
  };

  const getStockPercentage = (item: InventoryItem) => {
    const maxStock = item.reorderLevel * 5;
    return Math.min(100, (item.stockQuantity / maxStock) * 100);
  };

  const columns: DataTableColumn<InventoryItem>[] = useMemo(
    () => [
      {
        key: 'medication',
        label: 'Medication',
        render: (item) => (
          <div>
            <Text size="sm" fw={500}>
              {getMedicationName(item.medication)}
            </Text>
            <Text size="xs" c="dimmed">
              {getMedicationForm(item.medication)}
              {item.batchNumber && ` | Batch: ${item.batchNumber}`}
            </Text>
          </div>
        ),
      },
      {
        key: 'stock',
        label: 'Stock Level',
        width: 200,
        render: (item) => {
          const status = getStockStatus(item);
          return (
            <Stack gap={4}>
              <Group gap="xs">
                <Text size="sm" fw={500}>
                  {item.stockQuantity}
                </Text>
                <Text size="xs" c="dimmed">
                  (Reorder: {item.reorderLevel})
                </Text>
              </Group>
              <Progress value={getStockPercentage(item)} size="sm" color={status.color} />
            </Stack>
          );
        },
      },
      {
        key: 'status',
        label: 'Status',
        render: (item) => {
          const status = getStockStatus(item);
          return (
            <Badge color={status.color} variant="light">
              {status.label}
            </Badge>
          );
        },
      },
      {
        key: 'price',
        label: 'Unit Price',
        render: (item) => <Text size="sm">₦{item.unitPrice.toLocaleString()}</Text>,
      },
      {
        key: 'expiry',
        label: 'Expiry',
        render: (item) =>
          item.expiryDate ? (
            <Text size="sm" c={isExpiringSoon(item.expiryDate) ? 'orange' : undefined}>
              {item.expiryDate}
            </Text>
          ) : (
            <Text size="sm" c="dimmed">
              -
            </Text>
          ),
      },
    ],
    []
  );

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} height={50} />
        ))}
      </Stack>
    );
  }

  return (
    <>
      <Stack gap="md">
        <Group>
          <Card withBorder padding="sm" style={{ flex: 1 }}>
            <Group>
              <IconPackage size={24} color="var(--mantine-color-blue-6)" />
              <div>
                <Text size="xs" c="dimmed">
                  Total Items
                </Text>
                <Text fw={700}>{inventory.length}</Text>
              </div>
            </Group>
          </Card>
          <Card withBorder padding="sm" style={{ flex: 1 }} bg={lowStockCount > 0 ? 'orange.0' : undefined}>
            <Group>
              <IconAlertTriangle size={24} color="var(--mantine-color-orange-6)" />
              <div>
                <Text size="xs" c="dimmed">
                  Low Stock
                </Text>
                <Text fw={700} c={lowStockCount > 0 ? 'orange' : undefined}>
                  {lowStockCount}
                </Text>
              </div>
            </Group>
          </Card>
          <Card withBorder padding="sm" style={{ flex: 1 }} bg={outOfStockCount > 0 ? 'red.0' : undefined}>
            <Group>
              <IconAlertTriangle size={24} color="var(--mantine-color-red-6)" />
              <div>
                <Text size="xs" c="dimmed">
                  Out of Stock
                </Text>
                <Text fw={700} c={outOfStockCount > 0 ? 'red' : undefined}>
                  {outOfStockCount}
                </Text>
              </div>
            </Group>
          </Card>
        </Group>

        <Group>
          <TextInput
            placeholder="Search medications..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            data={[
              { value: 'all', label: 'All Items' },
              { value: 'low', label: 'Low Stock' },
              { value: 'out', label: 'Out of Stock' },
              { value: 'expiring', label: 'Expiring Soon' },
            ]}
            style={{ width: 160 }}
          />
        </Group>

        <DataTable
          data={filteredInventory}
          columns={columns}
          keyExtractor={(item) => item.medication.id || ''}
          onNewClick={openNewMedModal}
          newButtonLabel="Add Medication"
          onRefresh={loadInventory}
          emptyMessage="No medications found"
          actionsColumnWidth={80}
          renderRowActions={(item) => (
            <Tooltip label="Adjust Stock">
              <ActionIcon variant="light" onClick={() => handleOpenAdjust(item)}>
                <IconEdit size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        />
      </Stack>

      <Modal
        opened={adjustModalOpened}
        onClose={closeAdjustModal}
        title="Adjust Stock"
        size="md"
      >
        {selectedItem && (
          <Stack gap="md">
            <Card withBorder padding="sm" bg="gray.0">
              <Text size="sm" fw={500}>
                {getMedicationName(selectedItem.medication)}
              </Text>
              <Text size="xs" c="dimmed">
                Current Stock: {selectedItem.stockQuantity}
              </Text>
            </Card>

            <NumberInput
              label="Adjustment Quantity"
              description="Use negative values to decrease stock"
              value={adjustQuantity}
              onChange={(val) => setAdjustQuantity(typeof val === 'number' ? val : 0)}
              required
            />

            <Text size="sm">
              New Stock Level:{' '}
              <strong>{Math.max(0, selectedItem.stockQuantity + adjustQuantity)}</strong>
            </Text>

            <TextInput
              label="Reason for Adjustment"
              placeholder="e.g., Stock count correction, Expired stock removal"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              required
            />

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeAdjustModal}>
                Cancel
              </Button>
              <Button onClick={handleAdjustStock} loading={processing}>
                Apply Adjustment
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <Modal opened={newMedModalOpened} onClose={closeNewMedModal} title="Add New Medication" size="lg">
        <Stack gap="md">
          <TextInput
            label="Medication Name"
            placeholder="e.g., Paracetamol 500mg"
            value={newMedForm.name}
            onChange={(e) => setNewMedForm({ ...newMedForm, name: e.target.value })}
            required
          />

          <Group grow>
            <NativeSelect
              label="Form"
              value={newMedForm.form}
              onChange={(e) => setNewMedForm({ ...newMedForm, form: e.target.value })}
              data={[
                { value: '', label: 'Select form...' },
                { value: 'Tablet', label: 'Tablet' },
                { value: 'Capsule', label: 'Capsule' },
                { value: 'Syrup', label: 'Syrup' },
                { value: 'Injection', label: 'Injection' },
                { value: 'Cream', label: 'Cream' },
                { value: 'Ointment', label: 'Ointment' },
                { value: 'Drops', label: 'Drops' },
                { value: 'Inhaler', label: 'Inhaler' },
                { value: 'Suspension', label: 'Suspension' },
              ]}
            />
            <TextInput
              label="Strength"
              placeholder="e.g., 500mg"
              value={newMedForm.strength}
              onChange={(e) => setNewMedForm({ ...newMedForm, strength: e.target.value })}
            />
          </Group>

          <Group grow>
            <NumberInput
              label="Initial Stock Quantity"
              value={newMedForm.stockQuantity}
              onChange={(val) => setNewMedForm({ ...newMedForm, stockQuantity: typeof val === 'number' ? val : 0 })}
              min={0}
            />
            <NumberInput
              label="Reorder Level"
              value={newMedForm.reorderLevel}
              onChange={(val) => setNewMedForm({ ...newMedForm, reorderLevel: typeof val === 'number' ? val : 50 })}
              min={0}
            />
          </Group>

          <NumberInput
            label="Unit Price (₦)"
            value={newMedForm.unitPrice}
            onChange={(val) => setNewMedForm({ ...newMedForm, unitPrice: typeof val === 'number' ? val : 0 })}
            min={0}
            leftSection="₦"
          />

          <Group grow>
            <TextInput
              label="Batch Number"
              placeholder="e.g., BTH-2024-001"
              value={newMedForm.batchNumber}
              onChange={(e) => setNewMedForm({ ...newMedForm, batchNumber: e.target.value })}
            />
            <TextInput
              label="Expiry Date"
              type="date"
              value={newMedForm.expiryDate}
              onChange={(e) => setNewMedForm({ ...newMedForm, expiryDate: e.target.value })}
            />
          </Group>

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeNewMedModal}>
              Cancel
            </Button>
            <Button onClick={handleCreateMedication} loading={processing}>
              Add Medication
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

function getMedicationName(medication: Medication): string {
  return medication.code?.text ||
    medication.code?.coding?.[0]?.display ||
    medication.identifier?.[0]?.value ||
    'Unknown Medication';
}

function getMedicationForm(medication: Medication): string {
  return medication.form?.text ||
    medication.form?.coding?.[0]?.display ||
    '';
}

function isExpiringSoon(expiryDate: string): boolean {
  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
  return new Date(expiryDate) <= thirtyDaysFromNow;
}
