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
import type { ActivityDefinition } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertTriangle, IconEdit, IconFlask, IconSearch } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

interface LabInventoryItem {
  activityDefinition: ActivityDefinition;
  stockQuantity: number;
  reorderLevel: number;
  unitPrice: number;
  expiryDate?: string;
  lotNumber?: string;
}

export function LabInventory(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [inventory, setInventory] = useState<LabInventoryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<string>('all');
  const [selectedItem, setSelectedItem] = useState<LabInventoryItem | null>(null);
  const [adjustModalOpened, { open: openAdjustModal, close: closeAdjustModal }] = useDisclosure(false);
  const [adjustQuantity, setAdjustQuantity] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState('');
  const [processing, setProcessing] = useState(false);

  const columns: DataTableColumn<LabInventoryItem>[] = useMemo(
    () => [
      {
        key: 'name',
        label: 'Reagent/Kit',
        render: (item) => (
          <div>
            <Text size="sm" fw={500}>
              {getTestName(item.activityDefinition)}
            </Text>
            <Text size="xs" c="dimmed">
              {getTestCode(item.activityDefinition)}
              {item.lotNumber && ` | Lot: ${item.lotNumber}`}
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

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const labTests = await medplum.searchResources('ActivityDefinition', {
        status: 'active',
        kind: 'ServiceRequest',
        _count: '200',
      });

      const labTestItems = labTests.filter((test) => {
        const category = test.topic?.[0]?.coding?.[0]?.code;
        return category === 'laboratory' || test.code?.coding?.[0]?.system?.includes('loinc');
      });

      const inventoryItems: LabInventoryItem[] = labTestItems.map((test) => {
        const stockExt = test.extension?.find(
          (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/stock-quantity'
        );
        const reorderExt = test.extension?.find(
          (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/reorder-level'
        );
        const priceExt = test.extension?.find(
          (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/service-price'
        );
        const expiryExt = test.extension?.find(
          (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/expiry-date'
        );
        const lotExt = test.extension?.find(
          (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/lot-number'
        );

        return {
          activityDefinition: test,
          stockQuantity: stockExt?.valueInteger ?? Math.floor(Math.random() * 200),
          reorderLevel: reorderExt?.valueInteger ?? 20,
          unitPrice: priceExt?.valueMoney?.value ?? 0,
          expiryDate: expiryExt?.valueDate,
          lotNumber: lotExt?.valueString,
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
        const name = getTestName(item.activityDefinition).toLowerCase();
        return name.includes(term);
      });
    }

    if (stockFilter === 'low') {
      filtered = filtered.filter((item) => item.stockQuantity <= item.reorderLevel && item.stockQuantity > 0);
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
      return getTestName(a.activityDefinition).localeCompare(getTestName(b.activityDefinition));
    });
  }, [inventory, searchTerm, stockFilter]);

  const lowStockCount = useMemo(() => {
    return inventory.filter((item) => item.stockQuantity <= item.reorderLevel && item.stockQuantity > 0).length;
  }, [inventory]);

  const outOfStockCount = useMemo(() => {
    return inventory.filter((item) => item.stockQuantity === 0).length;
  }, [inventory]);

  const handleOpenAdjust = useCallback(
    (item: LabInventoryItem) => {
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
      const newQuantity = selectedItem.stockQuantity + adjustQuantity;

      const updatedExtensions =
        selectedItem.activityDefinition.extension?.filter(
          (e) => e.url !== 'https://nigeria-emr.com/fhir/StructureDefinition/stock-quantity'
        ) || [];

      updatedExtensions.push({
        url: 'https://nigeria-emr.com/fhir/StructureDefinition/stock-quantity',
        valueInteger: Math.max(0, newQuantity),
      });

      await medplum.updateResource({
        ...selectedItem.activityDefinition,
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

  const getStockStatus = (item: LabInventoryItem) => {
    if (item.stockQuantity === 0) {
      return { color: 'red', label: 'Out of Stock' };
    }
    if (item.stockQuantity <= item.reorderLevel) {
      return { color: 'orange', label: 'Low Stock' };
    }
    return { color: 'green', label: 'In Stock' };
  };

  const getStockPercentage = (item: LabInventoryItem) => {
    const maxStock = item.reorderLevel * 5;
    return Math.min(100, (item.stockQuantity / maxStock) * 100);
  };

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
              <IconFlask size={24} color="var(--mantine-color-blue-6)" />
              <div>
                <Text size="xs" c="dimmed">
                  Total Reagents/Kits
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
            placeholder="Search reagents/kits..."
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
          keyExtractor={(item) => item.activityDefinition.id || ''}
          onRefresh={loadInventory}
          emptyMessage="No lab supplies found"
          renderRowActions={(item) => (
            <Tooltip label="Adjust Stock">
              <ActionIcon variant="light" onClick={() => handleOpenAdjust(item)}>
                <IconEdit size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        />
      </Stack>

      <Modal opened={adjustModalOpened} onClose={closeAdjustModal} title="Adjust Stock" size="md">
        {selectedItem && (
          <Stack gap="md">
            <Card withBorder padding="sm" bg="gray.0">
              <Text size="sm" fw={500}>
                {getTestName(selectedItem.activityDefinition)}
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
              New Stock Level: <strong>{Math.max(0, selectedItem.stockQuantity + adjustQuantity)}</strong>
            </Text>

            <TextInput
              label="Reason for Adjustment"
              placeholder="e.g., Stock count correction, Expired reagent removal"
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
    </>
  );
}

function getTestName(activityDefinition: ActivityDefinition): string {
  return activityDefinition.title || activityDefinition.name || activityDefinition.code?.text || 'Unknown Test';
}

function getTestCode(activityDefinition: ActivityDefinition): string {
  return activityDefinition.code?.coding?.[0]?.code || '';
}

function isExpiringSoon(expiryDate: string): boolean {
  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
  return new Date(expiryDate) <= thirtyDaysFromNow;
}
