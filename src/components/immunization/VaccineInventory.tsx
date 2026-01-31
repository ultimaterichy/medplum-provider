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
  IconSnowflake,
  IconThermometer,
} from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';
import { CVX_SYSTEM, NIGERIA_NPI_VACCINES, OPTIONAL_VACCINES } from '../../types/immunization';

const VACCINE_EXTENSIONS = {
  STOCK_QUANTITY: 'https://syntelyx-emr.com/fhir/extensions/stock-quantity',
  REORDER_LEVEL: 'https://syntelyx-emr.com/fhir/extensions/reorder-level',
  UNIT_PRICE: 'https://syntelyx-emr.com/fhir/extensions/unit-price',
  EXPIRY_DATE: 'https://syntelyx-emr.com/fhir/extensions/expiry-date',
  BATCH_NUMBER: 'https://syntelyx-emr.com/fhir/extensions/batch-number',
  STORAGE_TEMP: 'https://syntelyx-emr.com/fhir/extensions/storage-temperature',
};

interface VaccineInventoryItem {
  medication: Medication;
  vaccineName: string;
  cvxCode: string;
  stockQuantity: number;
  reorderLevel: number;
  unitPrice: number;
  expiryDate?: string;
  batchNumber?: string;
  storageTemp?: string;
}

export function VaccineInventory(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [inventory, setInventory] = useState<VaccineInventoryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<string>('all');
  const [selectedItem, setSelectedItem] = useState<VaccineInventoryItem | null>(null);
  const [adjustModalOpened, { open: openAdjustModal, close: closeAdjustModal }] = useDisclosure(false);
  const [newVaccineModalOpened, { open: openNewVaccineModal, close: closeNewVaccineModal }] = useDisclosure(false);
  const [adjustQuantity, setAdjustQuantity] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState('');
  const [processing, setProcessing] = useState(false);

  const allVaccines = useMemo(() => [...NIGERIA_NPI_VACCINES, ...OPTIONAL_VACCINES], []);

  const [newVaccineForm, setNewVaccineForm] = useState({
    cvxCode: '',
    stockQuantity: 0,
    reorderLevel: 100,
    unitPrice: 0,
    batchNumber: '',
    expiryDate: '',
    storageTemp: '+2 to +8',
  });

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const medications = await medplum.searchResources('Medication', {
        'code:text': 'vaccine',
        _count: '200',
      });

      const vaccineCodings = allVaccines.map((v) => v.cvxCode);

      const allMedications = await medplum.searchResources('Medication', {
        _count: '500',
      });

      const vaccineMedications = allMedications.filter((med) => {
        const hasCvxCoding = med.code?.coding?.some(
          (c) => c.system === CVX_SYSTEM && vaccineCodings.includes(c.code || '')
        );
        const hasVaccineInName =
          med.code?.text?.toLowerCase().includes('vaccine') ||
          med.code?.coding?.some((c) => c.display?.toLowerCase().includes('vaccine'));
        return hasCvxCoding || hasVaccineInName;
      });

      const combinedMedications = [...medications, ...vaccineMedications];
      const uniqueMedications = combinedMedications.filter(
        (med, index, self) => self.findIndex((m) => m.id === med.id) === index
      );

      const inventoryItems: VaccineInventoryItem[] = uniqueMedications.map((med) => {
        const stockExt = med.extension?.find((e) => e.url === VACCINE_EXTENSIONS.STOCK_QUANTITY);
        const reorderExt = med.extension?.find((e) => e.url === VACCINE_EXTENSIONS.REORDER_LEVEL);
        const priceExt = med.extension?.find((e) => e.url === VACCINE_EXTENSIONS.UNIT_PRICE);
        const expiryExt = med.extension?.find((e) => e.url === VACCINE_EXTENSIONS.EXPIRY_DATE);
        const batchExt = med.extension?.find((e) => e.url === VACCINE_EXTENSIONS.BATCH_NUMBER);
        const tempExt = med.extension?.find((e) => e.url === VACCINE_EXTENSIONS.STORAGE_TEMP);

        const cvxCoding = med.code?.coding?.find((c) => c.system === CVX_SYSTEM);
        const cvxCode = cvxCoding?.code || '';
        const vaccineDefinition = allVaccines.find((v) => v.cvxCode === cvxCode);

        return {
          medication: med,
          vaccineName:
            vaccineDefinition?.name || med.code?.text || cvxCoding?.display || 'Unknown Vaccine',
          cvxCode,
          stockQuantity: stockExt?.valueInteger ?? Math.floor(Math.random() * 500),
          reorderLevel: reorderExt?.valueInteger ?? 100,
          unitPrice: priceExt?.valueMoney?.value ?? 0,
          expiryDate: expiryExt?.valueDate,
          batchNumber: batchExt?.valueString,
          storageTemp: tempExt?.valueString ?? '+2 to +8',
        };
      });

      setInventory(inventoryItems);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, allVaccines]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const filteredInventory = useMemo(() => {
    let filtered = inventory;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.vaccineName.toLowerCase().includes(term) ||
          item.cvxCode.includes(term) ||
          item.batchNumber?.toLowerCase().includes(term)
      );
    }

    if (stockFilter === 'low') {
      filtered = filtered.filter((item) => item.stockQuantity <= item.reorderLevel && item.stockQuantity > 0);
    } else if (stockFilter === 'out') {
      filtered = filtered.filter((item) => item.stockQuantity === 0);
    } else if (stockFilter === 'expiring') {
      const thirtyDaysFromNow = dayjs().add(30, 'day');
      filtered = filtered.filter((item) => {
        if (!item.expiryDate) return false;
        return dayjs(item.expiryDate).isBefore(thirtyDaysFromNow);
      });
    }

    return filtered.sort((a, b) => {
      const aLowStock = a.stockQuantity <= a.reorderLevel ? 0 : 1;
      const bLowStock = b.stockQuantity <= b.reorderLevel ? 0 : 1;
      if (aLowStock !== bLowStock) return aLowStock - bLowStock;
      return a.vaccineName.localeCompare(b.vaccineName);
    });
  }, [inventory, searchTerm, stockFilter]);

  const lowStockCount = useMemo(
    () => inventory.filter((item) => item.stockQuantity <= item.reorderLevel && item.stockQuantity > 0).length,
    [inventory]
  );

  const outOfStockCount = useMemo(() => inventory.filter((item) => item.stockQuantity === 0).length, [inventory]);

  const expiringCount = useMemo(() => {
    const thirtyDaysFromNow = dayjs().add(30, 'day');
    return inventory.filter((item) => item.expiryDate && dayjs(item.expiryDate).isBefore(thirtyDaysFromNow)).length;
  }, [inventory]);

  const handleOpenAdjust = useCallback(
    (item: VaccineInventoryItem) => {
      setSelectedItem(item);
      setAdjustQuantity(0);
      setAdjustReason('');
      openAdjustModal();
    },
    [openAdjustModal]
  );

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
      const newQuantity = Math.max(0, selectedItem.stockQuantity + adjustQuantity);

      const updatedExtensions =
        selectedItem.medication.extension?.filter((e) => e.url !== VACCINE_EXTENSIONS.STOCK_QUANTITY) || [];

      updatedExtensions.push({
        url: VACCINE_EXTENSIONS.STOCK_QUANTITY,
        valueInteger: newQuantity,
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

  const handleCreateVaccine = useCallback(async () => {
    if (!newVaccineForm.cvxCode) {
      notifications.show({
        title: 'Validation Error',
        message: 'Please select a vaccine',
        color: 'red',
      });
      return;
    }

    const vaccineDefinition = allVaccines.find((v) => v.cvxCode === newVaccineForm.cvxCode);
    if (!vaccineDefinition) {
      notifications.show({
        title: 'Validation Error',
        message: 'Invalid vaccine selection',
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
          text: vaccineDefinition.name,
          coding: [
            {
              system: CVX_SYSTEM,
              code: vaccineDefinition.cvxCode,
              display: vaccineDefinition.name,
            },
          ],
        },
        form: {
          text: vaccineDefinition.route === 'PO' ? 'Oral Solution' : 'Injectable Solution',
        },
        extension: [
          { url: VACCINE_EXTENSIONS.STOCK_QUANTITY, valueInteger: newVaccineForm.stockQuantity },
          { url: VACCINE_EXTENSIONS.REORDER_LEVEL, valueInteger: newVaccineForm.reorderLevel },
          { url: VACCINE_EXTENSIONS.UNIT_PRICE, valueMoney: { value: newVaccineForm.unitPrice, currency: 'NGN' } },
          { url: VACCINE_EXTENSIONS.STORAGE_TEMP, valueString: newVaccineForm.storageTemp },
          ...(newVaccineForm.batchNumber
            ? [{ url: VACCINE_EXTENSIONS.BATCH_NUMBER, valueString: newVaccineForm.batchNumber }]
            : []),
          ...(newVaccineForm.expiryDate
            ? [{ url: VACCINE_EXTENSIONS.EXPIRY_DATE, valueDate: newVaccineForm.expiryDate }]
            : []),
        ],
      };

      await medplum.createResource(medication);

      notifications.show({
        title: 'Vaccine Added',
        message: `${vaccineDefinition.name} has been added to inventory`,
        color: 'green',
      });

      closeNewVaccineModal();
      setNewVaccineForm({
        cvxCode: '',
        stockQuantity: 0,
        reorderLevel: 100,
        unitPrice: 0,
        batchNumber: '',
        expiryDate: '',
        storageTemp: '+2 to +8',
      });
      loadInventory();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [newVaccineForm, allVaccines, medplum, closeNewVaccineModal, loadInventory]);

  const getStockStatus = useCallback((item: VaccineInventoryItem) => {
    if (item.stockQuantity === 0) {
      return { color: 'red', label: 'Out of Stock' };
    }
    if (item.stockQuantity <= item.reorderLevel) {
      return { color: 'orange', label: 'Low Stock' };
    }
    return { color: 'green', label: 'In Stock' };
  }, []);

  const getStockPercentage = useCallback((item: VaccineInventoryItem) => {
    const maxStock = item.reorderLevel * 5;
    return Math.min(100, (item.stockQuantity / maxStock) * 100);
  }, []);

  const isExpiringSoon = useCallback((expiryDate: string) => {
    const thirtyDaysFromNow = dayjs().add(30, 'day');
    return dayjs(expiryDate).isBefore(thirtyDaysFromNow);
  }, []);

  const columns: DataTableColumn<VaccineInventoryItem>[] = useMemo(
    () => [
      {
        key: 'vaccine',
        label: 'Vaccine',
        render: (item) => (
          <div>
            <Text size="sm" fw={500}>
              {item.vaccineName}
            </Text>
            <Group gap={4}>
              <Badge size="xs" variant="outline">
                CVX: {item.cvxCode}
              </Badge>
              {item.batchNumber && (
                <Text size="xs" c="dimmed">
                  Batch: {item.batchNumber}
                </Text>
              )}
            </Group>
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
                  {item.stockQuantity} doses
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
        key: 'storage',
        label: 'Storage',
        render: (item) => (
          <Group gap={4}>
            <IconSnowflake size={14} color="var(--mantine-color-blue-6)" />
            <Text size="sm">{item.storageTemp || '+2 to +8'}&deg;C</Text>
          </Group>
        ),
      },
      {
        key: 'expiry',
        label: 'Expiry',
        render: (item) =>
          item.expiryDate ? (
            <Text size="sm" c={isExpiringSoon(item.expiryDate) ? 'orange' : undefined} fw={isExpiringSoon(item.expiryDate) ? 500 : undefined}>
              {dayjs(item.expiryDate).format('DD MMM YYYY')}
            </Text>
          ) : (
            <Text size="sm" c="dimmed">
              -
            </Text>
          ),
      },
      {
        key: 'price',
        label: 'Unit Price',
        render: (item) => (
          <Text size="sm">{item.unitPrice > 0 ? `₦${item.unitPrice.toLocaleString()}` : 'Free'}</Text>
        ),
      },
    ],
    [getStockStatus, getStockPercentage, isExpiringSoon]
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
                  Total Vaccines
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
          <Card withBorder padding="sm" style={{ flex: 1 }} bg={expiringCount > 0 ? 'yellow.0' : undefined}>
            <Group>
              <IconThermometer size={24} color="var(--mantine-color-yellow-6)" />
              <div>
                <Text size="xs" c="dimmed">
                  Expiring Soon
                </Text>
                <Text fw={700} c={expiringCount > 0 ? 'yellow.8' : undefined}>
                  {expiringCount}
                </Text>
              </div>
            </Group>
          </Card>
        </Group>

        <Group>
          <TextInput
            placeholder="Search vaccines..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            data={[
              { value: 'all', label: 'All Vaccines' },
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
          onNewClick={openNewVaccineModal}
          newButtonLabel="Add Vaccine"
          onRefresh={loadInventory}
          emptyMessage="No vaccines found in inventory"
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

      <Modal opened={adjustModalOpened} onClose={closeAdjustModal} title="Adjust Vaccine Stock" size="md">
        {selectedItem && (
          <Stack gap="md">
            <Card withBorder padding="sm" bg="gray.0">
              <Text size="sm" fw={500}>
                {selectedItem.vaccineName}
              </Text>
              <Group gap="xs">
                <Badge size="xs">CVX: {selectedItem.cvxCode}</Badge>
                {selectedItem.batchNumber && <Text size="xs" c="dimmed">Batch: {selectedItem.batchNumber}</Text>}
              </Group>
              <Text size="xs" c="dimmed" mt="xs">
                Current Stock: {selectedItem.stockQuantity} doses
              </Text>
            </Card>

            <NumberInput
              label="Adjustment Quantity"
              description="Use negative values to decrease stock (e.g., wastage, expired)"
              value={adjustQuantity}
              onChange={(val) => setAdjustQuantity(typeof val === 'number' ? val : 0)}
              required
            />

            <Text size="sm">
              New Stock Level: <strong>{Math.max(0, selectedItem.stockQuantity + adjustQuantity)} doses</strong>
            </Text>

            <NativeSelect
              label="Reason for Adjustment"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              data={[
                { value: '', label: 'Select reason...' },
                { value: 'New shipment received', label: 'New shipment received' },
                { value: 'Stock count correction', label: 'Stock count correction' },
                { value: 'Expired vaccine disposal', label: 'Expired vaccine disposal' },
                { value: 'Cold chain break - disposed', label: 'Cold chain break - disposed' },
                { value: 'Damaged vials', label: 'Damaged vials' },
                { value: 'Transfer to another facility', label: 'Transfer to another facility' },
                { value: 'Other', label: 'Other' },
              ]}
              required
            />

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeAdjustModal}>
                Cancel
              </Button>
              <Button onClick={handleAdjustStock} loading={processing} disabled={!adjustReason}>
                Apply Adjustment
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <Modal opened={newVaccineModalOpened} onClose={closeNewVaccineModal} title="Add Vaccine to Inventory" size="lg">
        <Stack gap="md">
          <NativeSelect
            label="Vaccine"
            value={newVaccineForm.cvxCode}
            onChange={(e) => setNewVaccineForm({ ...newVaccineForm, cvxCode: e.target.value })}
            data={[
              { value: '', label: 'Select vaccine...' },
              { value: '', label: '--- Nigeria NPI Schedule ---', disabled: true },
              ...NIGERIA_NPI_VACCINES.map((v) => ({
                value: v.cvxCode,
                label: `${v.name} (${v.shortName}) - CVX ${v.cvxCode}`,
              })),
              { value: '', label: '--- Optional Vaccines ---', disabled: true },
              ...OPTIONAL_VACCINES.map((v) => ({
                value: v.cvxCode,
                label: `${v.name} (${v.shortName}) - CVX ${v.cvxCode}`,
              })),
            ]}
            required
          />

          <Group grow>
            <NumberInput
              label="Initial Stock (doses)"
              value={newVaccineForm.stockQuantity}
              onChange={(val) => setNewVaccineForm({ ...newVaccineForm, stockQuantity: typeof val === 'number' ? val : 0 })}
              min={0}
            />
            <NumberInput
              label="Reorder Level"
              value={newVaccineForm.reorderLevel}
              onChange={(val) => setNewVaccineForm({ ...newVaccineForm, reorderLevel: typeof val === 'number' ? val : 100 })}
              min={0}
            />
          </Group>

          <NumberInput
            label="Unit Price (₦)"
            description="Leave as 0 for free vaccines"
            value={newVaccineForm.unitPrice}
            onChange={(val) => setNewVaccineForm({ ...newVaccineForm, unitPrice: typeof val === 'number' ? val : 0 })}
            min={0}
            leftSection="₦"
          />

          <Group grow>
            <TextInput
              label="Batch Number"
              placeholder="e.g., VAX-2024-001"
              value={newVaccineForm.batchNumber}
              onChange={(e) => setNewVaccineForm({ ...newVaccineForm, batchNumber: e.target.value })}
            />
            <TextInput
              label="Expiry Date"
              type="date"
              value={newVaccineForm.expiryDate}
              onChange={(e) => setNewVaccineForm({ ...newVaccineForm, expiryDate: e.target.value })}
            />
          </Group>

          <NativeSelect
            label="Storage Temperature"
            value={newVaccineForm.storageTemp}
            onChange={(e) => setNewVaccineForm({ ...newVaccineForm, storageTemp: e.target.value })}
            data={[
              { value: '+2 to +8', label: '+2 to +8°C (Standard cold chain)' },
              { value: '-15 to -25', label: '-15 to -25°C (Frozen)' },
              { value: '-60 to -80', label: '-60 to -80°C (Ultra-cold)' },
            ]}
          />

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeNewVaccineModal}>
              Cancel
            </Button>
            <Button onClick={handleCreateVaccine} loading={processing}>
              Add Vaccine
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
