// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { createReference, formatHumanName } from '@medplum/core';
import type {
  DocumentReference,
  Encounter,
  MedicationAdministration,
  MedicationRequest,
  Observation,
  Patient,
  Practitioner,
  Reference,
  Task,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconChecklist,
  IconFileText,
  IconHeartbeat,
  IconPill,
  IconRefresh,
  IconUsers,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/nigeria-emr';
import { showErrorNotification } from '../../utils/notifications';

interface InpatientListItem {
  readonly id: string;
  readonly encounter: Encounter;
  readonly patient: Patient;
  readonly bedNumber: string;
  readonly ward: string;
}

interface MedicationDue {
  readonly id: string;
  readonly request: MedicationRequest;
  readonly patient: Patient;
  readonly encounter: Encounter;
  readonly medicationName: string;
  readonly dosage: string;
  readonly route: string;
  readonly dueTime: string;
  readonly status: 'due' | 'overdue' | 'given';
}

interface VitalsRecord {
  readonly patientId: string;
  readonly patientName: string;
  readonly bedNumber: string;
  readonly lastVitals?: string;
  readonly vitalsDue: boolean;
}

interface NursingNote {
  readonly id: string;
  readonly patientName: string;
  readonly bedNumber: string;
  readonly content: string;
  readonly author: string;
  readonly dateTime: string;
}

interface TaskItem {
  readonly id: string;
  readonly task: Task;
  readonly patientName: string;
  readonly bedNumber: string;
  readonly description: string;
  readonly priority: string;
  readonly status: string;
  readonly dueDate?: string;
}

export interface NursingStationProps {
  /** Ward to filter by */
  readonly ward?: string;
  /** Title for the component */
  readonly title?: string;
}

export function NursingStation(props: NursingStationProps): JSX.Element {
  const { ward, title = 'Nursing Station' } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<string | null>('patients');

  // Data states
  const [inpatients, setInpatients] = useState<InpatientListItem[]>([]);
  const [medications, setMedications] = useState<MedicationDue[]>([]);
  const [vitalsRecords, setVitalsRecords] = useState<VitalsRecord[]>([]);
  const [notes, setNotes] = useState<NursingNote[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  // Modal states
  const [vitalsModalOpened, { open: openVitalsModal, close: closeVitalsModal }] = useDisclosure(false);
  const [noteModalOpened, { open: openNoteModal, close: closeNoteModal }] = useDisclosure(false);
  const [selectedPatient, setSelectedPatient] = useState<InpatientListItem | null>(null);

  // Vitals form state
  const [vitalsForm, setVitalsForm] = useState({
    temperature: '',
    heartRate: '',
    bloodPressure: '',
    respiratoryRate: '',
    oxygenSaturation: '',
  });

  // Note form state
  const [noteContent, setNoteContent] = useState('');
  const [savingVitals, setSavingVitals] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const fetchData = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!options.silent) {
        setRefreshing(true);
      }
      try {
        // Fetch inpatient encounters
        const encounters = await medplum.searchResources('Encounter', {
          class: 'IMP',
          status: 'in-progress',
          _count: '100',
        });

        const inpatientList: InpatientListItem[] = [];
        const vitalsData: VitalsRecord[] = [];

        for (const encounter of encounters) {
          const extensions = encounter.extension ?? [];
          const wardExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.WARD_NAME);
          const bedNumberExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.BED_NUMBER);

          const encounterWard = wardExt?.valueString || 'Unknown';

          // Filter by ward if specified
          if (ward && encounterWard !== ward) {
            continue;
          }

          const patient = encounter.subject?.reference?.startsWith('Patient/')
            ? await medplum.readReference<Patient>(encounter.subject as Reference<Patient>)
            : undefined;

          if (patient) {
            const patientName = patient.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown';
            const bedNumber = bedNumberExt?.valueString || 'Unknown';

            inpatientList.push({
              id: encounter.id as string,
              encounter,
              patient,
              bedNumber,
              ward: encounterWard,
            });

            // Check for last vitals
            const lastVitalsObs = await medplum.searchResources('Observation', {
              subject: `Patient/${patient.id}`,
              category: 'vital-signs',
              _sort: '-date',
              _count: '1',
            });

            const lastVitalsDate = lastVitalsObs[0]?.effectiveDateTime;
            const hoursSinceVitals = lastVitalsDate
              ? (Date.now() - new Date(lastVitalsDate).getTime()) / (1000 * 60 * 60)
              : 999;

            vitalsData.push({
              patientId: patient.id as string,
              patientName,
              bedNumber,
              lastVitals: lastVitalsDate,
              vitalsDue: hoursSinceVitals >= 4, // Vitals due every 4 hours
            });
          }
        }

        // Sort by bed number
        inpatientList.sort((a, b) => a.bedNumber.localeCompare(b.bedNumber, undefined, { numeric: true }));

        setInpatients(inpatientList);
        setVitalsRecords(vitalsData);

        // Fetch medication requests for these patients
        const allMedications: MedicationDue[] = [];
        for (const inpatient of inpatientList) {
          const requests = await medplum.searchResources('MedicationRequest', {
            subject: `Patient/${inpatient.patient.id}`,
            status: 'active',
            _count: '20',
          });

          for (const request of requests) {
            allMedications.push({
              id: request.id as string,
              request,
              patient: inpatient.patient,
              encounter: inpatient.encounter,
              medicationName: request.medicationCodeableConcept?.text || 'Unknown medication',
              dosage: request.dosageInstruction?.[0]?.doseAndRate?.[0]?.doseQuantity?.value?.toString() || '',
              route: request.dosageInstruction?.[0]?.route?.text || '',
              dueTime: 'Now', // Simplified
              status: 'due',
            });
          }
        }
        setMedications(allMedications);

        // Fetch tasks
        const taskList: TaskItem[] = [];
        for (const inpatient of inpatientList) {
          const encounterTasks = await medplum.searchResources('Task', {
            encounter: `Encounter/${inpatient.encounter.id}`,
            status: 'requested,accepted,in-progress',
            _count: '20',
          });

          for (const task of encounterTasks) {
            taskList.push({
              id: task.id as string,
              task,
              patientName: inpatient.patient.name?.[0]
                ? formatHumanName(inpatient.patient.name[0])
                : 'Unknown',
              bedNumber: inpatient.bedNumber,
              description: task.description || task.code?.text || 'Task',
              priority: task.priority || 'routine',
              status: task.status || 'requested',
              dueDate: task.restriction?.period?.end,
            });
          }
        }
        setTasks(taskList);

        // Fetch recent nursing notes (DocumentReference)
        const notesList: NursingNote[] = [];
        for (const inpatient of inpatientList) {
          const docs = await medplum.searchResources('DocumentReference', {
            subject: `Patient/${inpatient.patient.id}`,
            category: 'nursing-note',
            _sort: '-date',
            _count: '5',
          });

          for (const doc of docs) {
            notesList.push({
              id: doc.id as string,
              patientName: inpatient.patient.name?.[0]
                ? formatHumanName(inpatient.patient.name[0])
                : 'Unknown',
              bedNumber: inpatient.bedNumber,
              content: doc.description || '',
              author: doc.author?.[0]?.display || 'Unknown',
              dateTime: doc.date || '',
            });
          }
        }
        setNotes(notesList);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoading(false);
        if (!options.silent) {
          setRefreshing(false);
        }
      }
    },
    [medplum, ward]
  );

  useEffect(() => {
    fetchData({ silent: true }).catch(showErrorNotification);
  }, [fetchData]);

  const handleRecordVitals = useCallback((inpatient: InpatientListItem) => {
    setSelectedPatient(inpatient);
    setVitalsForm({
      temperature: '',
      heartRate: '',
      bloodPressure: '',
      respiratoryRate: '',
      oxygenSaturation: '',
    });
    openVitalsModal();
  }, [openVitalsModal]);

  const handleAddNote = useCallback((inpatient: InpatientListItem) => {
    setSelectedPatient(inpatient);
    setNoteContent('');
    openNoteModal();
  }, [openNoteModal]);

  const saveVitals = useCallback(async () => {
    if (!selectedPatient) return;

    setSavingVitals(true);
    try {
      const now = new Date().toISOString();
      const patientRef = createReference<Patient>(selectedPatient.patient);
      const encounterRef = { reference: `Encounter/${selectedPatient.encounter.id}` };

      const observations: Observation[] = [];

      const addObservation = (value: string, code: string, display: string, unit: string): void => {
        if (!value) return;
        const numValue = parseFloat(value);
        if (isNaN(numValue)) return;

        observations.push({
          resourceType: 'Observation',
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'vital-signs',
                  display: 'Vital Signs',
                },
              ],
            },
          ],
          code: {
            coding: [{ system: 'http://loinc.org', code, display }],
            text: display,
          },
          subject: patientRef,
          encounter: encounterRef,
          effectiveDateTime: now,
          valueQuantity: {
            value: numValue,
            unit,
            system: 'http://unitsofmeasure.org',
          },
        });
      };

      addObservation(vitalsForm.temperature, '8310-5', 'Body temperature', 'Cel');
      addObservation(vitalsForm.heartRate, '8867-4', 'Heart rate', '/min');
      addObservation(vitalsForm.respiratoryRate, '9279-1', 'Respiratory rate', '/min');
      addObservation(vitalsForm.oxygenSaturation, '59408-5', 'Oxygen saturation', '%');

      // Blood pressure as string observation
      if (vitalsForm.bloodPressure) {
        observations.push({
          resourceType: 'Observation',
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'vital-signs',
                  display: 'Vital Signs',
                },
              ],
            },
          ],
          code: {
            coding: [{ system: 'http://loinc.org', code: '85354-9', display: 'Blood pressure' }],
            text: 'Blood pressure',
          },
          subject: patientRef,
          encounter: encounterRef,
          effectiveDateTime: now,
          valueString: vitalsForm.bloodPressure,
        });
      }

      await Promise.all(observations.map((obs) => medplum.createResource(obs)));

      closeVitalsModal();
      fetchData({ silent: true }).catch(showErrorNotification);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSavingVitals(false);
    }
  }, [selectedPatient, vitalsForm, medplum, closeVitalsModal, fetchData]);

  const saveNote = useCallback(async () => {
    if (!selectedPatient || !noteContent.trim()) return;

    setSavingNote(true);
    try {
      const profile = medplum.getProfile();

      const docRef: DocumentReference = {
        resourceType: 'DocumentReference',
        status: 'current',
        type: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '34117-2',
              display: 'History and physical note',
            },
          ],
          text: 'Nursing Note',
        },
        category: [
          {
            coding: [
              {
                system: 'https://nigeria-emr.com/codes/document-category',
                code: 'nursing-note',
                display: 'Nursing Note',
              },
            ],
          },
        ],
        subject: createReference<Patient>(selectedPatient.patient),
        date: new Date().toISOString(),
        author: profile ? [createReference(profile as Practitioner)] : undefined,
        description: noteContent.trim(),
        content: [
          {
            attachment: {
              contentType: 'text/plain',
              data: btoa(noteContent.trim()),
            },
          },
        ],
        context: {
          encounter: [{ reference: `Encounter/${selectedPatient.encounter.id}` }],
        },
      };

      await medplum.createResource(docRef);

      closeNoteModal();
      fetchData({ silent: true }).catch(showErrorNotification);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSavingNote(false);
    }
  }, [selectedPatient, noteContent, medplum, closeNoteModal, fetchData]);

  const administerMedication = useCallback(
    async (medication: MedicationDue) => {
      try {
        const profile = medplum.getProfile();

        const administration: MedicationAdministration = {
          resourceType: 'MedicationAdministration',
          status: 'completed',
          medicationCodeableConcept: medication.request.medicationCodeableConcept,
          subject: createReference<Patient>(medication.patient),
          context: { reference: `Encounter/${medication.encounter.id}` },
          effectiveDateTime: new Date().toISOString(),
          performer: profile
            ? [{ actor: createReference(profile as Practitioner) }]
            : undefined,
          request: { reference: `MedicationRequest/${medication.request.id}` },
          dosage: {
            text: `${medication.dosage} ${medication.route}`,
          },
        };

        await medplum.createResource(administration);

        // Update local state
        setMedications((prev) => prev.filter((m) => m.id !== medication.id));
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  const completeTask = useCallback(
    async (taskItem: TaskItem) => {
      try {
        await medplum.updateResource<Task>({
          ...taskItem.task,
          status: 'completed',
        });

        setTasks((prev) => prev.filter((t) => t.id !== taskItem.id));
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  if (loading) {
    return (
      <Group justify="center" py="xl">
        <Loader />
      </Group>
    );
  }

  return (
    <Stack gap="md">
      <Card withBorder padding="lg" shadow="sm">
        <Group justify="space-between">
          <div>
            <Title order={3}>{title}</Title>
            <Text size="sm" c="dimmed">
              {ward ? `${ward} - ` : ''}Manage patient care, medications, vitals, and tasks.
            </Text>
          </div>
          <ActionIcon
            variant="light"
            onClick={() => fetchData()}
            disabled={refreshing}
            aria-label="Refresh"
          >
            {refreshing ? <Loader size="xs" /> : <IconRefresh size={16} />}
          </ActionIcon>
        </Group>
      </Card>

      <Card withBorder padding="md" shadow="sm">
        <Tabs value={activeTab} onChange={setActiveTab}>
          <Tabs.List>
            <Tabs.Tab value="patients" leftSection={<IconUsers size={16} />}>
              Patients ({inpatients.length})
            </Tabs.Tab>
            <Tabs.Tab value="medications" leftSection={<IconPill size={16} />}>
              Medications ({medications.length})
            </Tabs.Tab>
            <Tabs.Tab value="vitals" leftSection={<IconHeartbeat size={16} />}>
              Vitals ({vitalsRecords.filter((v) => v.vitalsDue).length} due)
            </Tabs.Tab>
            <Tabs.Tab value="notes" leftSection={<IconFileText size={16} />}>
              Notes ({notes.length})
            </Tabs.Tab>
            <Tabs.Tab value="tasks" leftSection={<IconChecklist size={16} />}>
              Tasks ({tasks.length})
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="patients" pt="md">
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Bed</Table.Th>
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Ward</Table.Th>
                  <Table.Th>Actions</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {inpatients.map((inpatient) => (
                  <Table.Tr key={inpatient.id}>
                    <Table.Td>
                      <Text fw={600}>{inpatient.bedNumber}</Text>
                    </Table.Td>
                    <Table.Td>
                      {inpatient.patient.name?.[0]
                        ? formatHumanName(inpatient.patient.name[0])
                        : 'Unknown'}
                    </Table.Td>
                    <Table.Td>{inpatient.ward}</Table.Td>
                    <Table.Td>
                      <Group gap="xs">
                        <Button
                          size="xs"
                          variant="light"
                          leftSection={<IconHeartbeat size={14} />}
                          onClick={() => handleRecordVitals(inpatient)}
                        >
                          Vitals
                        </Button>
                        <Button
                          size="xs"
                          variant="light"
                          leftSection={<IconFileText size={14} />}
                          onClick={() => handleAddNote(inpatient)}
                        >
                          Note
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>

          <Tabs.Panel value="medications" pt="md">
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Medication</Table.Th>
                  <Table.Th>Dosage</Table.Th>
                  <Table.Th>Route</Table.Th>
                  <Table.Th>Due</Table.Th>
                  <Table.Th>Action</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {medications.map((med) => (
                  <Table.Tr key={med.id}>
                    <Table.Td>
                      {med.patient.name?.[0] ? formatHumanName(med.patient.name[0]) : 'Unknown'}
                    </Table.Td>
                    <Table.Td>{med.medicationName}</Table.Td>
                    <Table.Td>{med.dosage}</Table.Td>
                    <Table.Td>{med.route}</Table.Td>
                    <Table.Td>
                      <Badge color={med.status === 'overdue' ? 'red' : 'blue'} size="sm">
                        {med.dueTime}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Button
                        size="xs"
                        color="green"
                        leftSection={<IconCheck size={14} />}
                        onClick={() => administerMedication(med)}
                      >
                        Given
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>

          <Tabs.Panel value="vitals" pt="md">
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Bed</Table.Th>
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Last Vitals</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>Action</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {vitalsRecords.map((record) => {
                  const inpatient = inpatients.find((i) => i.patient.id === record.patientId);
                  return (
                    <Table.Tr key={record.patientId}>
                      <Table.Td>{record.bedNumber}</Table.Td>
                      <Table.Td>{record.patientName}</Table.Td>
                      <Table.Td>
                        {record.lastVitals
                          ? new Date(record.lastVitals).toLocaleString()
                          : 'Never recorded'}
                      </Table.Td>
                      <Table.Td>
                        <Badge color={record.vitalsDue ? 'red' : 'green'} size="sm">
                          {record.vitalsDue ? 'Due' : 'OK'}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        {inpatient && (
                          <Button
                            size="xs"
                            variant="light"
                            leftSection={<IconHeartbeat size={14} />}
                            onClick={() => handleRecordVitals(inpatient)}
                          >
                            Record
                          </Button>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>

          <Tabs.Panel value="notes" pt="md">
            <Stack gap="sm">
              {notes.length === 0 ? (
                <Text c="dimmed">No nursing notes recorded yet.</Text>
              ) : (
                notes.map((note) => (
                  <Card key={note.id} withBorder padding="sm">
                    <Group justify="space-between" mb="xs">
                      <Group gap="xs">
                        <Text fw={600}>{note.patientName}</Text>
                        <Badge size="xs" variant="light">
                          Bed {note.bedNumber}
                        </Badge>
                      </Group>
                      <Text size="xs" c="dimmed">
                        {note.dateTime ? new Date(note.dateTime).toLocaleString() : ''} by {note.author}
                      </Text>
                    </Group>
                    <Text size="sm">{note.content}</Text>
                  </Card>
                ))
              )}
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="tasks" pt="md">
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Bed</Table.Th>
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Task</Table.Th>
                  <Table.Th>Priority</Table.Th>
                  <Table.Th>Due</Table.Th>
                  <Table.Th>Action</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {tasks.map((taskItem) => (
                  <Table.Tr key={taskItem.id}>
                    <Table.Td>{taskItem.bedNumber}</Table.Td>
                    <Table.Td>{taskItem.patientName}</Table.Td>
                    <Table.Td>{taskItem.description}</Table.Td>
                    <Table.Td>
                      <Badge
                        color={
                          taskItem.priority === 'urgent'
                            ? 'red'
                            : taskItem.priority === 'asap'
                            ? 'orange'
                            : 'gray'
                        }
                        size="sm"
                      >
                        {taskItem.priority}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      {taskItem.dueDate ? new Date(taskItem.dueDate).toLocaleDateString() : '—'}
                    </Table.Td>
                    <Table.Td>
                      <Button
                        size="xs"
                        color="green"
                        leftSection={<IconCheck size={14} />}
                        onClick={() => completeTask(taskItem)}
                      >
                        Complete
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>
        </Tabs>
      </Card>

      {/* Vitals Modal */}
      <Modal opened={vitalsModalOpened} onClose={closeVitalsModal} title="Record Vital Signs" size="md">
        {selectedPatient && (
          <Stack gap="md">
            <Text fw={600}>
              {selectedPatient.patient.name?.[0]
                ? formatHumanName(selectedPatient.patient.name[0])
                : 'Unknown'}{' '}
              - Bed {selectedPatient.bedNumber}
            </Text>

            <SimpleGrid cols={2}>
              <TextInput
                label="Temperature (°C)"
                placeholder="36.8"
                value={vitalsForm.temperature}
                onChange={(e) => setVitalsForm((prev) => ({ ...prev, temperature: e.currentTarget.value }))}
              />
              <TextInput
                label="Heart Rate (bpm)"
                placeholder="72"
                value={vitalsForm.heartRate}
                onChange={(e) => setVitalsForm((prev) => ({ ...prev, heartRate: e.currentTarget.value }))}
              />
              <TextInput
                label="Blood Pressure"
                placeholder="120/80"
                value={vitalsForm.bloodPressure}
                onChange={(e) => setVitalsForm((prev) => ({ ...prev, bloodPressure: e.currentTarget.value }))}
              />
              <TextInput
                label="Respiratory Rate"
                placeholder="16"
                value={vitalsForm.respiratoryRate}
                onChange={(e) => setVitalsForm((prev) => ({ ...prev, respiratoryRate: e.currentTarget.value }))}
              />
              <TextInput
                label="Oxygen Saturation (%)"
                placeholder="98"
                value={vitalsForm.oxygenSaturation}
                onChange={(e) => setVitalsForm((prev) => ({ ...prev, oxygenSaturation: e.currentTarget.value }))}
              />
            </SimpleGrid>

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeVitalsModal}>
                Cancel
              </Button>
              <Button loading={savingVitals} onClick={saveVitals}>
                Save Vitals
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      {/* Note Modal */}
      <Modal opened={noteModalOpened} onClose={closeNoteModal} title="Add Nursing Note" size="md">
        {selectedPatient && (
          <Stack gap="md">
            <Text fw={600}>
              {selectedPatient.patient.name?.[0]
                ? formatHumanName(selectedPatient.patient.name[0])
                : 'Unknown'}{' '}
              - Bed {selectedPatient.bedNumber}
            </Text>

            <Textarea
              label="Note"
              placeholder="Enter nursing note..."
              minRows={4}
              value={noteContent}
              onChange={(e) => setNoteContent(e.currentTarget.value)}
            />

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeNoteModal}>
                Cancel
              </Button>
              <Button loading={savingNote} onClick={saveNote} disabled={!noteContent.trim()}>
                Save Note
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
