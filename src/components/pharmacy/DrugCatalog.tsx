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
  Skeleton,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import type { Medication } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconEdit,
  IconPill,
  IconPlus,
  IconSearch,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

const DOSAGE_FORMS = [
  { value: 'tablet', label: 'Tablet' },
  { value: 'capsule', label: 'Capsule' },
  { value: 'syrup', label: 'Syrup' },
  { value: 'suspension', label: 'Suspension' },
  { value: 'injection', label: 'Injection' },
  { value: 'cream', label: 'Cream' },
  { value: 'ointment', label: 'Ointment' },
  { value: 'drops', label: 'Drops' },
  { value: 'inhaler', label: 'Inhaler' },
  { value: 'suppository', label: 'Suppository' },
  { value: 'patch', label: 'Patch' },
  { value: 'powder', label: 'Powder' },
];

const CATEGORIES = [
  { value: 'all', label: 'All Categories' },
  { value: 'antibiotic', label: 'Antibiotics' },
  { value: 'analgesic', label: 'Analgesics' },
  { value: 'antihypertensive', label: 'Antihypertensives' },
  { value: 'antidiabetic', label: 'Antidiabetics' },
  { value: 'antihistamine', label: 'Antihistamines' },
  { value: 'vitamin', label: 'Vitamins & Supplements' },
  { value: 'antimalarial', label: 'Antimalarials' },
  { value: 'cardiovascular', label: 'Cardiovascular' },
  { value: 'gastrointestinal', label: 'Gastrointestinal' },
  { value: 'other', label: 'Other' },
];

interface MedicationFormData {
  name: string;
  genericName: string;
  brandNames: string;
  form: string;
  strength: string;
  category: string;
  unitPrice: number;
  reorderLevel: number;
  description: string;
  isActive: boolean;
}

const emptyFormData: MedicationFormData = {
  name: '',
  genericName: '',
  brandNames: '',
  form: 'tablet',
  strength: '',
  category: 'other',
  unitPrice: 0,
  reorderLevel: 50,
  description: '',
  isActive: true,
};

export function DrugCatalog(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [medications, setMedications] = useState<Medication[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedMedication, setSelectedMedication] = useState<Medication | null>(null);
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [formData, setFormData] = useState<MedicationFormData>(emptyFormData);
  const [processing, setProcessing] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // Load medications
  const loadMedications = useCallback(async () => {
    setLoading(true);
    try {
      const meds = await medplum.searchResources('Medication', {
        _count: '500',
        _sort: 'code',
      });
      setMedications(meds);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadMedications();
  }, [loadMedications]);

  // Filter medications
  const filteredMedications = useMemo(() => {
    let filtered = medications;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((med) => {
        const name = getMedicationName(med).toLowerCase();
        const generic = med.extension?.find(
          (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/generic-name'
        )?.valueString?.toLowerCase() || '';
        return name.includes(term) || generic.includes(term);
      });
    }

    if (categoryFilter !== 'all') {
      filtered = filtered.filter((med) => {
        const category = med.extension?.find(
          (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/drug-category'
        )?.valueString;
        return category === categoryFilter;
      });
    }

    return filtered;
  }, [medications, searchTerm, categoryFilter]);

  const handleOpenAdd = useCallback(() => {
    setSelectedMedication(null);
    setFormData(emptyFormData);
    setIsEditing(false);
    openModal();
  }, [openModal]);

  const handleOpenEdit = useCallback((medication: Medication) => {
    setSelectedMedication(medication);
    setIsEditing(true);

    const priceExt = medication.extension?.find(
      (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/unit-price'
    );
    const reorderExt = medication.extension?.find(
      (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/reorder-level'
    );
    const categoryExt = medication.extension?.find(
      (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/drug-category'
    );
    const genericExt = medication.extension?.find(
      (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/generic-name'
    );
    const brandExt = medication.extension?.find(
      (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/brand-names'
    );

    setFormData({
      name: medication.code?.text || medication.code?.coding?.[0]?.display || '',
      genericName: genericExt?.valueString || '',
      brandNames: brandExt?.valueString || '',
      form: medication.form?.coding?.[0]?.code || 'tablet',
      strength: medication.amount?.numerator?.value?.toString() || '',
      category: categoryExt?.valueString || 'other',
      unitPrice: priceExt?.valueMoney?.value || 0,
      reorderLevel: reorderExt?.valueInteger || 50,
      description: medication.extension?.find(
        (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/description'
      )?.valueString || '',
      isActive: medication.status !== 'inactive',
    });

    openModal();
  }, [openModal]);

  const handleSave = useCallback(async () => {
    if (!formData.name.trim()) {
      notifications.show({
        title: 'Missing Name',
        message: 'Please enter a medication name',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const medication: Medication = {
        resourceType: 'Medication',
        ...(selectedMedication && { id: selectedMedication.id }),
        status: formData.isActive ? 'active' : 'inactive',
        code: {
          text: formData.name,
          coding: [
            {
              system: 'https://nigeria-emr.com/medication',
              display: formData.name,
            },
          ],
        },
        form: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm',
              code: formData.form,
              display: DOSAGE_FORMS.find((f) => f.value === formData.form)?.label,
            },
          ],
        },
        amount: formData.strength
          ? {
              numerator: {
                value: parseFloat(formData.strength) || undefined,
                unit: 'mg',
              },
            }
          : undefined,
        extension: [
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/unit-price',
            valueMoney: {
              value: formData.unitPrice,
              currency: 'NGN',
            },
          },
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/reorder-level',
            valueInteger: formData.reorderLevel,
          },
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/drug-category',
            valueString: formData.category,
          },
          ...(formData.genericName
            ? [
                {
                  url: 'https://nigeria-emr.com/fhir/StructureDefinition/generic-name',
                  valueString: formData.genericName,
                },
              ]
            : []),
          ...(formData.brandNames
            ? [
                {
                  url: 'https://nigeria-emr.com/fhir/StructureDefinition/brand-names',
                  valueString: formData.brandNames,
                },
              ]
            : []),
          ...(formData.description
            ? [
                {
                  url: 'https://nigeria-emr.com/fhir/StructureDefinition/description',
                  valueString: formData.description,
                },
              ]
            : []),
        ],
      };

      if (isEditing && selectedMedication) {
        await medplum.updateResource(medication);
        notifications.show({
          title: 'Medication Updated',
          message: 'Medication details have been saved',
          color: 'green',
          icon: <IconCheck size={16} />,
        });
      } else {
        await medplum.createResource(medication);
        notifications.show({
          title: 'Medication Added',
          message: 'New medication has been added to the catalog',
          color: 'green',
          icon: <IconCheck size={16} />,
        });
      }

      closeModal();
      loadMedications();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [formData, isEditing, selectedMedication, medplum, closeModal, loadMedications]);

  const columns: DataTableColumn<Medication>[] = useMemo(
    () => [
      {
        key: 'name',
        label: 'Name',
        render: (med) => (
          <Text size="sm" fw={500}>
            {getMedicationName(med)}
          </Text>
        ),
      },
      {
        key: 'generic',
        label: 'Generic Name',
        render: (med) => {
          const genericName = med.extension?.find(
            (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/generic-name'
          )?.valueString;
          return <Text size="sm">{genericName || '-'}</Text>;
        },
      },
      {
        key: 'form',
        label: 'Form',
        render: (med) => (
          <Badge variant="light">
            {med.form?.coding?.[0]?.display || med.form?.text || '-'}
          </Badge>
        ),
      },
      {
        key: 'strength',
        label: 'Strength',
        render: (med) => (
          <Text size="sm">
            {med.amount?.numerator?.value
              ? `${med.amount.numerator.value} ${med.amount.numerator.unit || 'mg'}`
              : '-'}
          </Text>
        ),
      },
      {
        key: 'category',
        label: 'Category',
        render: (med) => {
          const category = med.extension?.find(
            (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/drug-category'
          )?.valueString;
          return (
            <Text size="sm">
              {CATEGORIES.find((c) => c.value === category)?.label || category || '-'}
            </Text>
          );
        },
      },
      {
        key: 'price',
        label: 'Unit Price',
        render: (med) => {
          const price = med.extension?.find(
            (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/unit-price'
          )?.valueMoney?.value;
          return <Text size="sm">₦{(price || 0).toLocaleString()}</Text>;
        },
      },
      {
        key: 'status',
        label: 'Status',
        render: (med) => (
          <Badge
            size="sm"
            color={med.status === 'active' ? 'green' : 'gray'}
            variant="light"
          >
            {med.status === 'active' ? 'Active' : 'Inactive'}
          </Badge>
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
        <Title order={4}>Drug Catalog</Title>

        {/* Filters */}
        <Group>
          <TextInput
            placeholder="Search medications..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            data={CATEGORIES}
            style={{ width: 180 }}
          />
        </Group>

        {/* Medications Table */}
        <DataTable
          data={filteredMedications}
          columns={columns}
          keyExtractor={(med) => med.id || ''}
          onRefresh={loadMedications}
          onNewClick={handleOpenAdd}
          newButtonLabel="Add Medication"
          emptyMessage="No medications found"
          actionsColumnWidth={80}
          renderRowActions={(med) => (
            <Tooltip label="Edit">
              <ActionIcon variant="light" onClick={() => handleOpenEdit(med)}>
                <IconEdit size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        />
      </Stack>

      {/* Add/Edit Modal */}
      <Modal
        opened={modalOpened}
        onClose={closeModal}
        title={isEditing ? 'Edit Medication' : 'Add New Medication'}
        size="lg"
      >
        <Stack gap="md">
          <TextInput
            label="Medication Name"
            placeholder="e.g., Paracetamol 500mg"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            required
          />

          <Group grow>
            <TextInput
              label="Generic Name"
              placeholder="e.g., Acetaminophen"
              value={formData.genericName}
              onChange={(e) => setFormData({ ...formData, genericName: e.target.value })}
            />
            <TextInput
              label="Brand Names"
              placeholder="e.g., Tylenol, Panadol"
              value={formData.brandNames}
              onChange={(e) => setFormData({ ...formData, brandNames: e.target.value })}
            />
          </Group>

          <Group grow>
            <NativeSelect
              label="Dosage Form"
              value={formData.form}
              onChange={(e) => setFormData({ ...formData, form: e.target.value })}
              data={DOSAGE_FORMS}
            />
            <TextInput
              label="Strength"
              placeholder="e.g., 500"
              value={formData.strength}
              onChange={(e) => setFormData({ ...formData, strength: e.target.value })}
            />
          </Group>

          <Group grow>
            <NativeSelect
              label="Category"
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              data={CATEGORIES.filter((c) => c.value !== 'all')}
            />
            <NumberInput
              label="Unit Price (₦)"
              value={formData.unitPrice}
              onChange={(val) => setFormData({ ...formData, unitPrice: typeof val === 'number' ? val : 0 })}
              min={0}
              thousandSeparator=","
            />
          </Group>

          <NumberInput
            label="Reorder Level"
            description="Alert when stock falls below this level"
            value={formData.reorderLevel}
            onChange={(val) => setFormData({ ...formData, reorderLevel: typeof val === 'number' ? val : 50 })}
            min={0}
          />

          <Textarea
            label="Description"
            placeholder="Additional notes about this medication..."
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            rows={2}
          />

          <Switch
            label="Active"
            description="Inactive medications won't appear in prescription searches"
            checked={formData.isActive}
            onChange={(e) => setFormData({ ...formData, isActive: e.currentTarget.checked })}
          />

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeModal}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={processing}>
              {isEditing ? 'Save Changes' : 'Add Medication'}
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
    'Unknown Medication';
}
