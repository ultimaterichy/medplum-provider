// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  Modal,
  NumberInput,
  Paper,
  ScrollArea,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';

import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatHumanName } from '@medplum/core';
import type { Practitioner, Schedule, Slot } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCalendar,
  IconCheck,
  IconClock,
  IconCopy,
  IconPencil,
  IconPlus,
  IconTrash,
  IconVideo,
  IconX,
} from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

export interface ProviderScheduleVirtualProps {
  readonly practitioner: Practitioner;
  readonly onSlotCreated?: (slot: Slot) => void;
  readonly onScheduleUpdated?: (schedule: Schedule) => void;
}

interface TimeSlotTemplate {
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
  isVirtual: boolean;
}

interface WeeklySchedule {
  monday: TimeSlotTemplate[];
  tuesday: TimeSlotTemplate[];
  wednesday: TimeSlotTemplate[];
  thursday: TimeSlotTemplate[];
  friday: TimeSlotTemplate[];
  saturday: TimeSlotTemplate[];
  sunday: TimeSlotTemplate[];
}

type DayOfWeek = keyof WeeklySchedule;

const DAYS_OF_WEEK: DayOfWeek[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_LABELS: Record<DayOfWeek, string> = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
  sunday: 'Sun',
};

const DEFAULT_SLOT_TEMPLATE: TimeSlotTemplate = {
  startTime: '09:00',
  endTime: '17:00',
  slotDurationMinutes: 30,
  bufferMinutes: 5,
  isVirtual: true,
};

export function ProviderScheduleVirtual(props: ProviderScheduleVirtualProps): JSX.Element {
  const { practitioner, onSlotCreated, onScheduleUpdated } = props;
  const medplum = useMedplum();

  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'week' | 'day'>('week');
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());

  const [weeklySchedule, setWeeklySchedule] = useState<WeeklySchedule>({
    monday: [{ ...DEFAULT_SLOT_TEMPLATE }],
    tuesday: [{ ...DEFAULT_SLOT_TEMPLATE }],
    wednesday: [{ ...DEFAULT_SLOT_TEMPLATE }],
    thursday: [{ ...DEFAULT_SLOT_TEMPLATE }],
    friday: [{ ...DEFAULT_SLOT_TEMPLATE }],
    saturday: [],
    sunday: [],
  });

  const [slotModalOpened, { open: openSlotModal, close: closeSlotModal }] = useDisclosure(false);
  const [editingDay, setEditingDay] = useState<DayOfWeek | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<TimeSlotTemplate>({ ...DEFAULT_SLOT_TEMPLATE });

  const providerName = practitioner.name?.[0] ? formatHumanName(practitioner.name[0]) : 'Provider';

  useEffect(() => {
    loadScheduleAndSlots();
  }, [practitioner.id]);

  const loadScheduleAndSlots = useCallback(async () => {
    setLoading(true);
    try {
      const schedules = await medplum.searchResources('Schedule', {
        actor: `Practitioner/${practitioner.id}`,
        _count: '1',
      });

      if (schedules.length > 0) {
        setSchedule(schedules[0]);

        const startOfWeek = dayjs(selectedDate).startOf('week').toISOString();
        const endOfWeek = dayjs(selectedDate).endOf('week').toISOString();

        const existingSlots = await medplum.searchResources('Slot', `schedule=Schedule/${schedules[0].id}&start=ge${startOfWeek}&start=le${endOfWeek}&_count=200`);

        setSlots(existingSlots);
      }
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, practitioner.id, selectedDate]);

  const handleCreateSchedule = useCallback(async () => {
    setSaving(true);
    try {
      const newSchedule = await medplum.createResource<Schedule>({
        resourceType: 'Schedule',
        active: true,
        actor: [createReference(practitioner)],
        serviceType: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/service-type',
                code: '124',
                display: 'Telemedicine',
              },
            ],
            text: 'Telemedicine Consultation',
          },
        ],
        planningHorizon: {
          start: new Date().toISOString(),
          end: dayjs().add(3, 'months').toISOString(),
        },
      });

      setSchedule(newSchedule);
      onScheduleUpdated?.(newSchedule);

      notifications.show({
        title: 'Schedule Created',
        message: 'Your telemedicine schedule has been created',
        color: 'green',
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [medplum, practitioner, onScheduleUpdated]);

  const handleGenerateSlots = useCallback(
    async (date: Date, templates: TimeSlotTemplate[]) => {
      if (!schedule) return;

      setSaving(true);
      try {
        const createdSlots: Slot[] = [];

        for (const template of templates) {
          const [startHour, startMinute] = template.startTime.split(':').map(Number);
          const [endHour, endMinute] = template.endTime.split(':').map(Number);

          let currentTime = dayjs(date).hour(startHour).minute(startMinute).second(0);
          const endTime = dayjs(date).hour(endHour).minute(endMinute).second(0);

          while (currentTime.add(template.slotDurationMinutes, 'minutes').isBefore(endTime) || 
                 currentTime.add(template.slotDurationMinutes, 'minutes').isSame(endTime)) {
            const slotEnd = currentTime.add(template.slotDurationMinutes, 'minutes');

            const slot = await medplum.createResource<Slot>({
              resourceType: 'Slot',
              schedule: createReference(schedule),
              status: 'free',
              start: currentTime.toISOString(),
              end: slotEnd.toISOString(),
              serviceType: [
                {
                  coding: [
                    {
                      system: 'http://terminology.hl7.org/CodeSystem/service-type',
                      code: template.isVirtual ? '124' : '117',
                      display: template.isVirtual ? 'Telemedicine' : 'General Practice',
                    },
                  ],
                },
              ],
            });

            createdSlots.push(slot);
            currentTime = slotEnd.add(template.bufferMinutes, 'minutes');
          }
        }

        setSlots((prev) => [...prev, ...createdSlots]);

        notifications.show({
          title: 'Slots Generated',
          message: `${createdSlots.length} appointment slots created`,
          color: 'green',
        });

        createdSlots.forEach((slot) => onSlotCreated?.(slot));
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setSaving(false);
      }
    },
    [schedule, medplum, onSlotCreated]
  );

  const handleDeleteSlot = useCallback(
    async (slotId: string) => {
      try {
        await medplum.deleteResource('Slot', slotId);
        setSlots((prev) => prev.filter((s) => s.id !== slotId));
        notifications.show({
          title: 'Slot Deleted',
          message: 'The appointment slot has been removed',
          color: 'green',
        });
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  const handleUpdateDaySchedule = useCallback(
    (day: DayOfWeek, templates: TimeSlotTemplate[]) => {
      setWeeklySchedule((prev) => ({
        ...prev,
        [day]: templates,
      }));
    },
    []
  );

  const handleOpenEditModal = useCallback((day: DayOfWeek) => {
    setEditingDay(day);
    setEditingTemplate(
      weeklySchedule[day][0] || { ...DEFAULT_SLOT_TEMPLATE }
    );
    openSlotModal();
  }, [weeklySchedule, openSlotModal]);

  const handleSaveTemplate = useCallback(() => {
    if (!editingDay) return;

    setWeeklySchedule((prev) => ({
      ...prev,
      [editingDay]: [editingTemplate],
    }));

    closeSlotModal();
    setEditingDay(null);

    notifications.show({
      title: 'Template Saved',
      message: `${DAY_LABELS[editingDay]} schedule updated`,
      color: 'green',
    });
  }, [editingDay, editingTemplate, closeSlotModal]);

  const handleApplyToWeek = useCallback(async () => {
    if (!schedule) return;

    setSaving(true);
    try {
      const startOfWeek = dayjs(selectedDate).startOf('week');

      for (let i = 0; i < 7; i++) {
        const day = DAYS_OF_WEEK[i];
        const templates = weeklySchedule[day];
        if (templates.length > 0) {
          const date = startOfWeek.add(i, 'day').toDate();
          await handleGenerateSlots(date, templates);
        }
      }
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [schedule, selectedDate, weeklySchedule, handleGenerateSlots]);

  const getSlotsByDay = useCallback(
    (date: Date) => {
      const dayStart = dayjs(date).startOf('day');
      const dayEnd = dayjs(date).endOf('day');

      return slots.filter((slot) => {
        const slotStart = dayjs(slot.start);
        return slotStart.isAfter(dayStart) && slotStart.isBefore(dayEnd);
      });
    },
    [slots]
  );

  if (loading) {
    return (
      <Card withBorder>
        <Stack align="center" py="xl">
          <Text>Loading schedule...</Text>
        </Stack>
      </Card>
    );
  }

  if (!schedule) {
    return (
      <Card withBorder>
        <Stack align="center" py="xl" gap="md">
          <IconCalendar size={48} color="gray" />
          <Title order={4}>No Telemedicine Schedule</Title>
          <Text c="dimmed" ta="center">
            You haven't set up your telemedicine schedule yet.
            <br />
            Create one to start accepting virtual appointments.
          </Text>
          <Button leftSection={<IconPlus size={16} />} onClick={handleCreateSchedule} loading={saving}>
            Create Telemedicine Schedule
          </Button>
        </Stack>
      </Card>
    );
  }

  return (
    <>
      <Stack gap="md">
        <Card withBorder>
          <Group justify="space-between" mb="md">
            <Group gap="xs">
              <IconVideo size={24} />
              <Title order={4}>Virtual Appointment Schedule</Title>
            </Group>
            <Group gap="xs">
              <SegmentedControl
                size="xs"
                value={viewMode}
                onChange={(v) => setViewMode(v as 'week' | 'day')}
                data={[
                  { label: 'Week', value: 'week' },
                  { label: 'Day', value: 'day' },
                ]}
              />
              <TextInput
                type="date"
                value={dayjs(selectedDate).format('YYYY-MM-DD')}
                onChange={(e) => {
                  const newDate = new Date(e.currentTarget.value);
                  if (!isNaN(newDate.getTime())) {
                    setSelectedDate(newDate);
                  }
                }}
                size="xs"
                leftSection={<IconCalendar size={14} />}
              />
            </Group>
          </Group>

          <Text size="sm" c="dimmed" mb="md">
            Configure your weekly availability for telemedicine consultations
          </Text>

          <SimpleGrid cols={{ base: 1, sm: 4, md: 7 }} spacing="xs">
            {DAYS_OF_WEEK.map((day) => {
              const templates = weeklySchedule[day];
              const hasSlots = templates.length > 0;
              const dayDate = dayjs(selectedDate).startOf('week').add(DAYS_OF_WEEK.indexOf(day), 'day');
              const existingSlots = getSlotsByDay(dayDate.toDate());

              return (
                <Paper key={day} withBorder p="xs" radius="md">
                  <Stack gap="xs">
                    <Group justify="space-between">
                      <Text size="sm" fw={500} tt="capitalize">
                        {DAY_LABELS[day]}
                      </Text>
                      <ActionIcon size="xs" variant="subtle" onClick={() => handleOpenEditModal(day)}>
                        <IconPencil size={12} />
                      </ActionIcon>
                    </Group>

                    {hasSlots ? (
                      <>
                        <Text size="xs" c="dimmed">
                          {templates[0].startTime} - {templates[0].endTime}
                        </Text>
                        <Badge size="xs" variant="light" color={templates[0].isVirtual ? 'blue' : 'gray'}>
                          {templates[0].slotDurationMinutes}min slots
                        </Badge>
                        {existingSlots.length > 0 && (
                          <Badge size="xs" variant="dot" color="green">
                            {existingSlots.length} slots
                          </Badge>
                        )}
                      </>
                    ) : (
                      <Text size="xs" c="dimmed" fs="italic">
                        Not available
                      </Text>
                    )}
                  </Stack>
                </Paper>
              );
            })}
          </SimpleGrid>

          <Divider my="md" />

          <Group justify="flex-end">
            <Button
              leftSection={<IconCalendar size={16} />}
              onClick={handleApplyToWeek}
              loading={saving}
            >
              Generate Slots for Week
            </Button>
          </Group>
        </Card>

        <Card withBorder>
          <Group justify="space-between" mb="md">
            <Title order={5}>Existing Slots</Title>
            <Badge>{slots.length} total</Badge>
          </Group>

          <ScrollArea h={300}>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Date</Table.Th>
                  <Table.Th>Time</Table.Th>
                  <Table.Th>Duration</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>Type</Table.Th>
                  <Table.Th></Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {slots.slice(0, 50).map((slot) => {
                  const start = dayjs(slot.start);
                  const end = dayjs(slot.end);
                  const duration = end.diff(start, 'minutes');
                  const isVirtual = slot.serviceType?.[0]?.coding?.[0]?.code === '124';

                  return (
                    <Table.Tr key={slot.id}>
                      <Table.Td>{start.format('ddd, MMM D')}</Table.Td>
                      <Table.Td>
                        {start.format('h:mm A')} - {end.format('h:mm A')}
                      </Table.Td>
                      <Table.Td>{duration} min</Table.Td>
                      <Table.Td>
                        <Badge
                          size="sm"
                          color={
                            slot.status === 'free'
                              ? 'green'
                              : slot.status === 'busy'
                                ? 'red'
                                : 'gray'
                          }
                        >
                          {slot.status}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        {isVirtual && (
                          <Badge size="sm" variant="light" leftSection={<IconVideo size={10} />}>
                            Virtual
                          </Badge>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Tooltip label="Delete slot">
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="red"
                            onClick={() => slot.id && handleDeleteSlot(slot.id)}
                            disabled={slot.status !== 'free'}
                          >
                            <IconTrash size={14} />
                          </ActionIcon>
                        </Tooltip>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </ScrollArea>
        </Card>
      </Stack>

      <Modal opened={slotModalOpened} onClose={closeSlotModal} title={`Edit ${editingDay ? DAY_LABELS[editingDay] : ''} Schedule`}>
        <Stack gap="md">
          <Switch
            label="Available for appointments"
            checked={editingTemplate.isVirtual || editingTemplate.startTime !== ''}
            onChange={(e) => {
              if (!e.currentTarget.checked) {
                setEditingTemplate({ ...DEFAULT_SLOT_TEMPLATE, startTime: '', endTime: '' });
              } else {
                setEditingTemplate({ ...DEFAULT_SLOT_TEMPLATE });
              }
            }}
          />

          {(editingTemplate.startTime !== '' || editingTemplate.isVirtual) && (
            <>
              <Group grow>
                <TextInput
                  type="time"
                  label="Start Time"
                  value={editingTemplate.startTime}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setEditingTemplate((prev) => ({ ...prev, startTime: e.currentTarget.value }))
                  }
                />
                <TextInput
                  type="time"
                  label="End Time"
                  value={editingTemplate.endTime}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setEditingTemplate((prev) => ({ ...prev, endTime: e.currentTarget.value }))
                  }
                />
              </Group>

              <Group grow>
                <NumberInput
                  label="Slot Duration (minutes)"
                  value={editingTemplate.slotDurationMinutes}
                  onChange={(v) =>
                    setEditingTemplate((prev) => ({ ...prev, slotDurationMinutes: Number(v) || 30 }))
                  }
                  min={10}
                  max={120}
                  step={5}
                />
                <NumberInput
                  label="Buffer Between Slots (minutes)"
                  value={editingTemplate.bufferMinutes}
                  onChange={(v) =>
                    setEditingTemplate((prev) => ({ ...prev, bufferMinutes: Number(v) || 0 }))
                  }
                  min={0}
                  max={30}
                  step={5}
                />
              </Group>

              <Checkbox
                label="Virtual/Telemedicine appointments"
                checked={editingTemplate.isVirtual}
                onChange={(e) =>
                  setEditingTemplate((prev) => ({ ...prev, isVirtual: e.currentTarget.checked }))
                }
              />
            </>
          )}

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeSlotModal}>
              Cancel
            </Button>
            <Button onClick={handleSaveTemplate}>Save</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
