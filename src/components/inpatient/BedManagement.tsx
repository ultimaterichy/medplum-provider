// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  Loader,
  Modal,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { formatHumanName } from '@medplum/core';
import type { Encounter, Location, Patient, Reference } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconBed,
  IconBuildingHospital,
  IconClock,
  IconPlus,
  IconRefresh,
  IconSparkles,
  IconTool,
  IconUser,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS, type BedStatus } from '../../types/syntelyx-emr';
import { showErrorNotification } from '../../utils/notifications';

interface BedItem {
  readonly id: string;
  readonly location: Location;
  readonly bedNumber: string;
  readonly ward: string;
  readonly wardId?: string;
  readonly status: BedStatus;
  readonly currentPatient?: Patient;
  readonly currentEncounter?: Encounter;
  readonly lastStatusChange?: string;
}

interface WardItem {
  readonly id: string;
  readonly location: Location;
  readonly name: string;
  readonly bedCount: number;
}

const BED_STATUS_CONFIG: Record<BedStatus, { label: string; color: string; icon: typeof IconBed }> = {
  available: { label: 'Available', color: 'green', icon: IconBed },
  occupied: { label: 'Occupied', color: 'blue', icon: IconUser },
  reserved: { label: 'Reserved', color: 'yellow', icon: IconClock },
  cleaning: { label: 'Cleaning', color: 'orange', icon: IconSparkles },
  maintenance: { label: 'Maintenance', color: 'red', icon: IconTool },
};

export interface BedManagementProps {
  /** Title for the component */
  readonly title?: string;
  /** Auto refresh interval in ms (0 to disable) */
  readonly autoRefreshMs?: number;
  /** Callback when a bed is selected */
  readonly onBedSelect?: (bed: BedItem) => void;
}

export function BedManagement(props: BedManagementProps): JSX.Element {
  const { title = 'Bed Management', autoRefreshMs = 30000, onBedSelect } = props;

  const medplum = useMedplum();
  const [beds, setBeds] = useState<BedItem[]>([]);
  const [wards, setWards] = useState<WardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedWard, setSelectedWard] = useState<string | null>(null);
  const [selectedBed, setSelectedBed] = useState<BedItem | null>(null);
  const [detailsOpened, { open: openDetails, close: closeDetails }] = useDisclosure(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Create Ward Modal
  const [createWardOpened, { open: openCreateWard, close: closeCreateWard }] = useDisclosure(false);
  const [newWardName, setNewWardName] = useState('');
  const [newWardDescription, setNewWardDescription] = useState('');
  const [creatingWard, setCreatingWard] = useState(false);

  // Create Bed Modal
  const [createBedOpened, { open: openCreateBed, close: closeCreateBed }] = useDisclosure(false);
  const [newBedNumber, setNewBedNumber] = useState('');
  const [newBedWardId, setNewBedWardId] = useState<string | null>(null);
  const [newBedCount, setNewBedCount] = useState<number | string>(1);
  const [creatingBed, setCreatingBed] = useState(false);

  const fetchData = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!options.silent) {
        setRefreshing(true);
      }
      try {
        // Fetch all ward locations (type = wa for ward)
        const wardLocations = await medplum.searchResources('Location', {
          type: 'wa',
          _count: '100',
        });

        const wardItems: WardItem[] = wardLocations.map((location) => ({
          id: location.id as string,
          location,
          name: location.name || 'Unknown Ward',
          bedCount: 0, // Will be updated below
        }));

        // Fetch all bed locations (type = bd for bed)
        const bedLocations = await medplum.searchResources('Location', {
          type: 'bd',
          _count: '200',
        });

        const bedItems: BedItem[] = await Promise.all(
          bedLocations.map(async (location) => {
            const extensions = location.extension ?? [];
            const statusExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.BED_STATUS);
            const bedNumberExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.BED_NUMBER);
            const wardExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.WARD_NAME);

            const status = (statusExt?.valueCode as BedStatus) || 'available';
            const bedNumber = bedNumberExt?.valueString || location.name || 'Unknown';
            const wardId = location.partOf?.reference?.replace('Location/', '');
            const ward = wardExt?.valueString || location.partOf?.display || 'Unknown Ward';

            let currentPatient: Patient | undefined;
            let currentEncounter: Encounter | undefined;

            // If occupied, find the current encounter and patient
            if (status === 'occupied') {
              const encounters = await medplum.searchResources('Encounter', {
                location: `Location/${location.id}`,
                status: 'in-progress',
                class: 'IMP',
                _count: '1',
              });

              if (encounters.length > 0) {
                currentEncounter = encounters[0];
                if (currentEncounter.subject?.reference?.startsWith('Patient/')) {
                  currentPatient = await medplum.readReference<Patient>(
                    currentEncounter.subject as Reference<Patient>
                  );
                }
              }
            }

            return {
              id: location.id as string,
              location,
              bedNumber,
              ward,
              wardId,
              status,
              currentPatient,
              currentEncounter,
              lastStatusChange: location.meta?.lastUpdated,
            };
          })
        );

        // Update ward bed counts
        const updatedWards = wardItems.map((ward) => ({
          ...ward,
          bedCount: bedItems.filter((bed) => bed.wardId === ward.id).length,
        }));

        // Sort beds by ward, then bed number
        bedItems.sort((a, b) => {
          if (a.ward !== b.ward) {
            return a.ward.localeCompare(b.ward);
          }
          return a.bedNumber.localeCompare(b.bedNumber, undefined, { numeric: true });
        });

        setWards(updatedWards);
        setBeds(bedItems);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoading(false);
        if (!options.silent) {
          setRefreshing(false);
        }
      }
    },
    [medplum]
  );

  useEffect(() => {
    fetchData({ silent: true }).catch(showErrorNotification);

    if (autoRefreshMs <= 0 || typeof window === 'undefined') {
      return;
    }

    const interval = window.setInterval(() => {
      fetchData({ silent: true }).catch(showErrorNotification);
    }, autoRefreshMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [autoRefreshMs, fetchData]);

  const wardNames = useMemo(() => {
    if (!beds || beds.length === 0) {
      return [];
    }
    const wardSet = new Set(beds.map((bed) => bed.ward));
    return Array.from(wardSet).sort();
  }, [beds]);

  const filteredBeds = useMemo(() => {
    if (!selectedWard) {
      return beds;
    }
    return beds.filter((bed) => bed.ward === selectedWard);
  }, [beds, selectedWard]);

  const statusSummary = useMemo(() => {
    const summary: Record<BedStatus, number> = {
      available: 0,
      occupied: 0,
      reserved: 0,
      cleaning: 0,
      maintenance: 0,
    };
    for (const bed of filteredBeds) {
      summary[bed.status]++;
    }
    return summary;
  }, [filteredBeds]);

  const handleBedClick = useCallback(
    (bed: BedItem) => {
      setSelectedBed(bed);
      openDetails();
      onBedSelect?.(bed);
    },
    [onBedSelect, openDetails]
  );

  const handleStatusChange = useCallback(
    async (newStatus: BedStatus) => {
      if (!selectedBed) {
        return;
      }

      setUpdatingStatus(true);
      try {
        const updatedExtensions = [
          ...(selectedBed.location.extension ?? []).filter((ext) => ext.url !== FHIR_EXTENSIONS.BED_STATUS),
          {
            url: FHIR_EXTENSIONS.BED_STATUS,
            valueCode: newStatus,
          },
        ];

        await medplum.updateResource<Location>({
          ...selectedBed.location,
          extension: updatedExtensions,
        });

        // Update local state
        setBeds((prev) =>
          prev.map((bed) =>
            bed.id === selectedBed.id
              ? { ...bed, status: newStatus, currentPatient: undefined, currentEncounter: undefined }
              : bed
          )
        );

        setSelectedBed((prev) => (prev ? { ...prev, status: newStatus } : null));
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setUpdatingStatus(false);
      }
    },
    [medplum, selectedBed]
  );

  const handleCreateWard = useCallback(async () => {
    if (!newWardName.trim()) {
      showErrorNotification('Please enter a ward name');
      return;
    }

    setCreatingWard(true);
    try {
      const wardLocation: Location = {
        resourceType: 'Location',
        status: 'active',
        name: newWardName.trim(),
        description: newWardDescription.trim() || undefined,
        mode: 'instance',
        type: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v3-RoleCode',
                code: 'wa',
                display: 'Ward',
              },
            ],
            text: 'Ward',
          },
        ],
        physicalType: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/location-physical-type',
              code: 'wa',
              display: 'Ward',
            },
          ],
        },
      };

      await medplum.createResource(wardLocation);

      // Reset form and close modal
      setNewWardName('');
      setNewWardDescription('');
      closeCreateWard();

      // Refresh data
      fetchData({ silent: true }).catch(showErrorNotification);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setCreatingWard(false);
    }
  }, [medplum, newWardName, newWardDescription, closeCreateWard, fetchData]);

  const handleCreateBed = useCallback(async () => {
    if (!newBedWardId) {
      showErrorNotification('Please select a ward');
      return;
    }

    const count = typeof newBedCount === 'number' ? newBedCount : 1;
    if (count < 1) {
      showErrorNotification('Please enter a valid number of beds');
      return;
    }

    setCreatingBed(true);
    try {
      const selectedWardItem = wards.find((w) => w.id === newBedWardId);
      if (!selectedWardItem) {
        throw new Error('Ward not found');
      }

      // Get existing bed count for this ward to generate bed numbers
      const existingBeds = beds.filter((b) => b.wardId === newBedWardId);
      const startNumber = existingBeds.length + 1;

      // Create beds
      for (let i = 0; i < count; i++) {
        const bedNumber = newBedNumber.trim()
          ? count === 1
            ? newBedNumber.trim()
            : `${newBedNumber.trim()}-${i + 1}`
          : `${startNumber + i}`;

        const bedLocation: Location = {
          resourceType: 'Location',
          status: 'active',
          name: `Bed ${bedNumber}`,
          mode: 'instance',
          type: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v3-RoleCode',
                  code: 'bd',
                  display: 'Bed',
                },
              ],
              text: 'Bed',
            },
          ],
          physicalType: {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/location-physical-type',
                code: 'bd',
                display: 'Bed',
              },
            ],
          },
          partOf: {
            reference: `Location/${newBedWardId}`,
            display: selectedWardItem.name,
          },
          extension: [
            {
              url: FHIR_EXTENSIONS.BED_NUMBER,
              valueString: bedNumber,
            },
            {
              url: FHIR_EXTENSIONS.WARD_NAME,
              valueString: selectedWardItem.name,
            },
            {
              url: FHIR_EXTENSIONS.BED_STATUS,
              valueCode: 'available',
            },
          ],
        };

        await medplum.createResource(bedLocation);
      }

      // Reset form and close modal
      setNewBedNumber('');
      setNewBedWardId(null);
      setNewBedCount(1);
      closeCreateBed();

      // Refresh data
      fetchData({ silent: true }).catch(showErrorNotification);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setCreatingBed(false);
    }
  }, [medplum, newBedNumber, newBedWardId, newBedCount, wards, beds, closeCreateBed, fetchData]);

  const renderBedCard = (bed: BedItem): JSX.Element => {
    const config = BED_STATUS_CONFIG[bed.status];
    const StatusIcon = config.icon;

    return (
      <Card
        key={bed.id}
        withBorder
        padding="sm"
        shadow="xs"
        style={{ cursor: 'pointer' }}
        onClick={() => handleBedClick(bed)}
      >
        <Stack gap="xs">
          <Group justify="space-between">
            <Group gap="xs">
              <StatusIcon size={20} color={`var(--mantine-color-${config.color}-6)`} />
              <Text fw={600} size="sm">
                {bed.bedNumber}
              </Text>
            </Group>
            <Badge color={config.color} size="xs" variant="light">
              {config.label}
            </Badge>
          </Group>

          {bed.status === 'occupied' && bed.currentPatient && (
            <Text size="xs" c="dimmed" lineClamp={1}>
              {bed.currentPatient.name?.[0] ? formatHumanName(bed.currentPatient.name[0]) : 'Unknown patient'}
            </Text>
          )}

          {bed.status !== 'occupied' && (
            <Text size="xs" c="dimmed">
              {bed.ward}
            </Text>
          )}
        </Stack>
      </Card>
    );
  };

  return (
    <Stack gap="md">
      <Card withBorder padding="lg" shadow="sm">
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={3}>{title}</Title>
            <Text size="sm" c="dimmed">
              Visual overview of bed availability across wards.
            </Text>
          </div>

          <Group gap="xs">
            <Button size="xs" variant="light" leftSection={<IconBuildingHospital size={14} />} onClick={openCreateWard}>
              Add Ward
            </Button>
            <Button
              size="xs"
              variant="light"
              leftSection={<IconPlus size={14} />}
              onClick={openCreateBed}
              disabled={wards.length === 0}
            >
              Add Bed
            </Button>
            <NativeSelect
              value={selectedWard || ''}
              onChange={(e) => setSelectedWard(e.currentTarget.value || null)}
              size="xs"
              style={{ width: 150 }}
              data={[{ value: '', label: 'All Wards' }, ...(wardNames || []).map((ward) => ({ value: ward, label: ward }))]}
            />
            <ActionIcon variant="light" onClick={() => fetchData()} disabled={refreshing} aria-label="Refresh beds">
              {refreshing ? <Loader size="xs" /> : <IconRefresh size={16} />}
            </ActionIcon>
          </Group>
        </Group>

        <Divider my="md" />

        <Group gap="lg">
          {Object.entries(BED_STATUS_CONFIG).map(([status, config]) => (
            <Group key={status} gap="xs">
              <Badge color={config.color} size="sm" variant="light" leftSection={<config.icon size={12} />}>
                {config.label}
              </Badge>
              <Text fw={600} size="sm">
                {statusSummary[status as BedStatus]}
              </Text>
            </Group>
          ))}
        </Group>
      </Card>

      {/* Wards Summary */}
      {wards.length > 0 && (
        <Card withBorder padding="md" shadow="sm">
          <Title order={5} mb="sm">
            Wards ({wards.length})
          </Title>
          <Group gap="sm">
            {wards.map((ward) => (
              <Badge
                key={ward.id}
                size="lg"
                variant={selectedWard === ward.name ? 'filled' : 'light'}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelectedWard(selectedWard === ward.name ? null : ward.name)}
              >
                {ward.name} ({ward.bedCount} beds)
              </Badge>
            ))}
          </Group>
        </Card>
      )}

      {loading ? (
        <Group justify="center" py="xl">
          <Loader />
        </Group>
      ) : beds.length === 0 ? (
        <Card withBorder padding="xl">
          <Stack align="center" gap="md">
            <IconBed size={48} color="var(--mantine-color-gray-5)" />
            <Text c="dimmed" ta="center">
              No beds found. Start by creating a ward, then add beds to it.
            </Text>
            <Group>
              <Button variant="light" leftSection={<IconBuildingHospital size={16} />} onClick={openCreateWard}>
                Create Ward
              </Button>
            </Group>
          </Stack>
        </Card>
      ) : filteredBeds.length === 0 ? (
        <Card withBorder padding="lg">
          <Text c="dimmed">No beds found{selectedWard ? ` in ${selectedWard}` : ''}.</Text>
        </Card>
      ) : (
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4, lg: 6 }} spacing="sm">
          {filteredBeds.map(renderBedCard)}
        </SimpleGrid>
      )}

      {/* Bed Details Modal */}
      <Modal opened={detailsOpened} onClose={closeDetails} title="Bed Details" size="md">
        {selectedBed && (
          <Stack gap="md">
            <Grid>
              <Grid.Col span={6}>
                <Text size="sm" c="dimmed">
                  Bed Number
                </Text>
                <Text fw={600}>{selectedBed.bedNumber}</Text>
              </Grid.Col>
              <Grid.Col span={6}>
                <Text size="sm" c="dimmed">
                  Ward
                </Text>
                <Text fw={600}>{selectedBed.ward}</Text>
              </Grid.Col>
              <Grid.Col span={6}>
                <Text size="sm" c="dimmed">
                  Current Status
                </Text>
                <Badge color={BED_STATUS_CONFIG[selectedBed.status].color} variant="light">
                  {BED_STATUS_CONFIG[selectedBed.status].label}
                </Badge>
              </Grid.Col>
              <Grid.Col span={6}>
                <Text size="sm" c="dimmed">
                  Last Updated
                </Text>
                <Text size="sm">
                  {selectedBed.lastStatusChange
                    ? new Date(selectedBed.lastStatusChange).toLocaleString()
                    : 'Unknown'}
                </Text>
              </Grid.Col>
            </Grid>

            {selectedBed.currentPatient && (
              <>
                <Divider />
                <div>
                  <Text size="sm" c="dimmed" mb="xs">
                    Current Patient
                  </Text>
                  <Group gap="xs">
                    <IconUser size={16} />
                    <Text fw={600}>
                      {selectedBed.currentPatient.name?.[0]
                        ? formatHumanName(selectedBed.currentPatient.name[0])
                        : 'Unknown'}
                    </Text>
                  </Group>
                  {selectedBed.currentEncounter?.period?.start && (
                    <Text size="xs" c="dimmed" mt="xs">
                      Admitted: {new Date(selectedBed.currentEncounter.period.start).toLocaleDateString()}
                    </Text>
                  )}
                </div>
              </>
            )}

            <Divider />

            <div>
              <Text size="sm" c="dimmed" mb="sm">
                Change Status
              </Text>
              <Group gap="xs">
                {Object.entries(BED_STATUS_CONFIG).map(([status, config]) => (
                  <Tooltip key={status} label={config.label}>
                    <ActionIcon
                      variant={selectedBed.status === status ? 'filled' : 'light'}
                      color={config.color}
                      size="lg"
                      onClick={() => handleStatusChange(status as BedStatus)}
                      disabled={updatingStatus || selectedBed.status === status}
                      aria-label={`Set status to ${config.label}`}
                    >
                      {updatingStatus ? <Loader size="xs" /> : <config.icon size={18} />}
                    </ActionIcon>
                  </Tooltip>
                ))}
              </Group>
            </div>
          </Stack>
        )}
      </Modal>

      {/* Create Ward Modal */}
      <Modal opened={createWardOpened} onClose={closeCreateWard} title="Create New Ward" size="md">
        <Stack gap="md">
          <TextInput
            label="Ward Name"
            placeholder="e.g., Male Ward, Female Ward, Pediatric Ward"
            required
            value={newWardName}
            onChange={(e) => setNewWardName(e.currentTarget.value)}
          />
          <TextInput
            label="Description"
            placeholder="Optional description"
            value={newWardDescription}
            onChange={(e) => setNewWardDescription(e.currentTarget.value)}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeCreateWard}>
              Cancel
            </Button>
            <Button loading={creatingWard} onClick={handleCreateWard} leftSection={<IconBuildingHospital size={16} />}>
              Create Ward
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* Create Bed Modal */}
      <Modal opened={createBedOpened} onClose={closeCreateBed} title="Add Beds" size="md">
        <Stack gap="md">
          <NativeSelect
            label="Ward"
            required
            value={newBedWardId || ''}
            onChange={(e) => setNewBedWardId(e.currentTarget.value || null)}
            data={[{ value: '', label: 'Select a ward' }, ...(wards || []).map((w) => ({ value: w.id, label: `${w.name} (${w.bedCount} beds)` }))]}
          />
          <NumberInput
            label="Number of Beds to Create"
            placeholder="1"
            min={1}
            max={50}
            value={newBedCount}
            onChange={setNewBedCount}
          />
          <TextInput
            label="Bed Number Prefix (Optional)"
            placeholder="Leave empty for auto-numbering"
            value={newBedNumber}
            onChange={(e) => setNewBedNumber(e.currentTarget.value)}
            description="If creating multiple beds, numbers will be appended (e.g., A-1, A-2)"
          />
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeCreateBed}>
              Cancel
            </Button>
            <Button loading={creatingBed} onClick={handleCreateBed} leftSection={<IconPlus size={16} />}>
              Add {typeof newBedCount === 'number' && newBedCount > 1 ? `${newBedCount} Beds` : 'Bed'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
