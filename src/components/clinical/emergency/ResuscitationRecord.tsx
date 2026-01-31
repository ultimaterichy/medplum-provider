// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Timeline,
  Title,
} from '@mantine/core';
import { createReference } from '@medplum/core';
import type {
  Communication,
  Encounter,
  MedicationAdministration,
  Patient,
  Procedure,
  Resource,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconActivity, IconClipboardHeart, IconFlag, IconPill, IconStethoscope, IconUsers } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../../utils/notifications';

type ResusEventType = 'timeline' | 'medication' | 'procedure' | 'team' | 'outcome';

interface ResuscitationEvent {
  readonly id: string;
  readonly type: ResusEventType;
  readonly timestamp: string;
  readonly title: string;
  readonly details: string;
}

const EVENT_ICON: Record<ResusEventType, JSX.Element> = {
  timeline: <IconActivity size={16} />,
  medication: <IconPill size={16} />,
  procedure: <IconStethoscope size={16} />,
  team: <IconUsers size={16} />,
  outcome: <IconFlag size={16} />,
};

const CATEGORY_SYSTEM = 'https://syntelyx-emr.com/codes/resuscitation';

const localId = (): string => Math.random().toString(36).slice(2);

interface TimelineFormValues {
  readonly title: string;
  readonly details: string;
}

interface MedicationFormValues {
  readonly name: string;
  readonly dose: string;
  readonly route: string;
  readonly time: string;
  readonly notes: string;
}

interface ProcedureFormValues {
  readonly name: string;
  readonly performer: string;
  readonly time: string;
  readonly outcome: string;
  readonly notes: string;
}

interface TeamFormValues {
  readonly name: string;
  readonly role: string;
  readonly action: string;
  readonly time: string;
}

interface OutcomeFormValues {
  readonly disposition: string;
  readonly summary: string;
  readonly time: string;
}

const initialTimelineForm: TimelineFormValues = {
  title: '',
  details: '',
};

const initialMedicationForm: MedicationFormValues = {
  name: '',
  dose: '',
  route: '',
  time: '',
  notes: '',
};

const initialProcedureForm: ProcedureFormValues = {
  name: '',
  performer: '',
  time: '',
  outcome: '',
  notes: '',
};

const initialTeamForm: TeamFormValues = {
  name: '',
  role: '',
  action: '',
  time: '',
};

const initialOutcomeForm: OutcomeFormValues = {
  disposition: '',
  summary: '',
  time: '',
};

export interface ResuscitationRecordProps {
  readonly encounter: Encounter;
  readonly patient: Patient;
}

export function ResuscitationRecord(props: ResuscitationRecordProps): JSX.Element {
  const { encounter, patient } = props;

  const medplum = useMedplum();
  const [events, setEvents] = useState<ResuscitationEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [timelineForm, setTimelineForm] = useState<TimelineFormValues>(initialTimelineForm);
  const [medForm, setMedForm] = useState<MedicationFormValues>(initialMedicationForm);
  const [procedureForm, setProcedureForm] = useState<ProcedureFormValues>(initialProcedureForm);
  const [teamForm, setTeamForm] = useState<TeamFormValues>(initialTeamForm);
  const [outcomeForm, setOutcomeForm] = useState<OutcomeFormValues>(initialOutcomeForm);
  const [saving, setSaving] = useState<ResusEventType | undefined>();

  const patientReference = useMemo(() => createReference(patient), [patient]);

  const sortEvents = useCallback((input: ResuscitationEvent[]): ResuscitationEvent[] => {
    return [...input].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }, []);

  const formatTimestamp = (timestamp: string): string => {
    const date = new Date(timestamp);
    return date.toLocaleString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      month: 'short',
      day: 'numeric',
    });
  };

  const buildEvent = useCallback((resource: Resource): ResuscitationEvent | undefined => {
    switch (resource.resourceType) {
      case 'Communication': {
        const communication = resource as Communication;
        const code = communication.category?.[0]?.coding?.[0]?.code;
        let type: ResusEventType = 'timeline';
        if (code === 'resus-team') {
          type = 'team';
        } else if (code === 'resus-outcome') {
          type = 'outcome';
        }

        return {
          id: communication.id ?? localId(),
          type,
          timestamp: communication.sent || communication.received || communication.meta?.lastUpdated || new Date().toISOString(),
          title: communication.payload?.[0]?.contentString?.split('\n')[0] || communication.note?.[0]?.text || 'Resuscitation note',
          details: communication.payload?.map((payload) => payload.contentString).filter(Boolean).join('\n') || communication.note?.[0]?.text || '',
        };
      }
      case 'MedicationAdministration': {
        const medication = resource as MedicationAdministration;
        const name =
          medication.medicationCodeableConcept?.text ||
          medication.medicationCodeableConcept?.coding?.[0]?.display ||
          'Medication administered';
        const dose = medication.dosage?.text || medication.dosage?.dose?.value
          ? `${medication.dosage?.dose?.value ?? ''} ${medication.dosage?.dose?.unit ?? ''}`
          : '';
        const route = medication.dosage?.route?.text || medication.dosage?.route?.coding?.[0]?.display || '';
        const time =
          medication.effectiveDateTime ||
          medication.effectivePeriod?.start ||
          medication.meta?.lastUpdated ||
          new Date().toISOString();

        return {
          id: medication.id ?? localId(),
          type: 'medication',
          timestamp: time,
          title: name,
          details: [dose && `Dose: ${dose}`, route && `Route: ${route}`, medication.note?.[0]?.text]
            .filter(Boolean)
            .join(' • '),
        };
      }
      case 'Procedure': {
        const procedure = resource as Procedure;
        const title =
          procedure.code?.text || procedure.code?.coding?.[0]?.display || 'Procedure';
        const timestamp =
          procedure.performedDateTime ||
          procedure.performedPeriod?.start ||
          procedure.meta?.lastUpdated ||
          new Date().toISOString();

        return {
          id: procedure.id ?? localId(),
          type: 'procedure',
          timestamp,
          title,
          details: [
            procedure.performer?.[0]?.actor?.display && `Performer: ${procedure.performer[0].actor?.display}`,
            procedure.outcome?.text && `Outcome: ${procedure.outcome.text}`,
            procedure.note?.[0]?.text,
          ]
            .filter(Boolean)
            .join(' • '),
        };
      }
      default:
        return undefined;
    }
  }, []);

  const loadEvents = useCallback(async () => {
    if (!encounter.id) {
      setLoadingEvents(false);
      return;
    }

    setLoadingEvents(true);
    try {
      const [communications, medications, procedures] = await Promise.all([
        medplum.searchResources<'Communication'>('Communication', {
          encounter: `Encounter/${encounter.id}`,
          _count: '50',
          _sort: '-sent',
        }),
        medplum.searchResources<'MedicationAdministration'>('MedicationAdministration', {
          encounter: `Encounter/${encounter.id}`,
          _count: '50',
          _sort: '-_lastUpdated',
        }),
        medplum.searchResources<'Procedure'>('Procedure', {
          encounter: `Encounter/${encounter.id}`,
          _count: '50',
          _sort: '-performed',
        }),
      ]);

      const mapped = [
        ...communications.map(buildEvent).filter(Boolean),
        ...medications.map(buildEvent).filter(Boolean),
        ...procedures.map(buildEvent).filter(Boolean),
      ] as ResuscitationEvent[];

      setEvents(sortEvents(mapped));
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoadingEvents(false);
    }
  }, [buildEvent, encounter.id, medplum, sortEvents]);

  useEffect(() => {
    loadEvents().catch(showErrorNotification);
  }, [loadEvents]);

  const appendEvent = useCallback(
    (event: ResuscitationEvent) => {
      setEvents((prev) => sortEvents([...prev, event]));
    },
    [sortEvents]
  );

  const toIso = (value: string): string => {
    if (!value) {
      return new Date().toISOString();
    }
    return new Date(value).toISOString();
  };

  const handleAddTimelineEvent = useCallback(async () => {
    if (!encounter.id) {
      showErrorNotification('Encounter missing');
      return;
    }
    if (!timelineForm.title.trim() || !timelineForm.details.trim()) {
      showErrorNotification('Timeline entry requires a title and details');
      return;
    }

    setSaving('timeline');
    try {
      const communication: Communication = {
        resourceType: 'Communication',
        status: 'completed',
        category: [
          {
            coding: [
              {
                system: CATEGORY_SYSTEM,
                code: 'resus-timeline',
                display: 'Resuscitation Timeline',
              },
            ],
          },
        ],
        subject: patientReference,
        encounter: {
          reference: `Encounter/${encounter.id}`,
        },
        sent: new Date().toISOString(),
        payload: [
          {
            contentString: `${timelineForm.title}\n${timelineForm.details}`,
          },
        ],
      };

      const created = await medplum.createResource<Communication>(communication);
      const event = buildEvent(created);
      if (event) {
        appendEvent(event);
      }
      setTimelineForm(initialTimelineForm);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(undefined);
    }
  }, [appendEvent, buildEvent, encounter.id, medplum, patientReference, timelineForm.details, timelineForm.title]);

  const handleAddMedication = useCallback(async () => {
    if (!encounter.id) {
      showErrorNotification('Encounter missing');
      return;
    }
    if (!medForm.name.trim()) {
      showErrorNotification('Medication name is required');
      return;
    }

    setSaving('medication');
    try {
      const medication: MedicationAdministration = {
        resourceType: 'MedicationAdministration',
        status: 'completed',
        subject: patientReference,
        context: {
          reference: `Encounter/${encounter.id}`,
        },
        effectiveDateTime: toIso(medForm.time),
        medicationCodeableConcept: {
          text: medForm.name,
        },
        dosage: {
          text: [medForm.dose, medForm.route].filter(Boolean).join(' • '),
        },
        note: medForm.notes
          ? [
              {
                text: medForm.notes,
              },
            ]
          : undefined,
      };

      const created = await medplum.createResource<MedicationAdministration>(medication);
      const event = buildEvent(created);
      if (event) {
        appendEvent(event);
      }
      setMedForm(initialMedicationForm);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(undefined);
    }
  }, [
    appendEvent,
    buildEvent,
    encounter.id,
    medForm.dose,
    medForm.name,
    medForm.notes,
    medForm.route,
    medForm.time,
    medplum,
    patientReference,
  ]);

  const handleAddProcedure = useCallback(async () => {
    if (!encounter.id) {
      showErrorNotification('Encounter missing');
      return;
    }
    if (!procedureForm.name.trim()) {
      showErrorNotification('Procedure name is required');
      return;
    }

    setSaving('procedure');
    try {
      const procedure: Procedure = {
        resourceType: 'Procedure',
        status: 'completed',
        subject: patientReference,
        encounter: {
          reference: `Encounter/${encounter.id}`,
        },
        performedDateTime: toIso(procedureForm.time),
        code: {
          text: procedureForm.name,
        },
        performer: procedureForm.performer
          ? [
              {
                actor: {
                  display: procedureForm.performer,
                },
              },
            ]
          : undefined,
        outcome: procedureForm.outcome ? { text: procedureForm.outcome } : undefined,
        note: procedureForm.notes
          ? [
              {
                text: procedureForm.notes,
              },
            ]
          : undefined,
      };

      const created = await medplum.createResource<Procedure>(procedure);
      const event = buildEvent(created);
      if (event) {
        appendEvent(event);
      }
      setProcedureForm(initialProcedureForm);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(undefined);
    }
  }, [
    appendEvent,
    buildEvent,
    encounter.id,
    medplum,
    patientReference,
    procedureForm.name,
    procedureForm.notes,
    procedureForm.outcome,
    procedureForm.performer,
    procedureForm.time,
  ]);

  const handleAddTeamEntry = useCallback(async () => {
    if (!encounter.id) {
      showErrorNotification('Encounter missing');
      return;
    }
    if (!teamForm.name.trim()) {
      showErrorNotification('Team member is required');
      return;
    }

    setSaving('team');
    try {
      const communication: Communication = {
        resourceType: 'Communication',
        status: 'completed',
        category: [
          {
            coding: [
              {
                system: CATEGORY_SYSTEM,
                code: 'resus-team',
                display: 'Resuscitation Team',
              },
            ],
          },
        ],
        subject: patientReference,
        encounter: {
          reference: `Encounter/${encounter.id}`,
        },
        sent: toIso(teamForm.time),
        payload: [
          {
            contentString: `${teamForm.name} (${teamForm.role})\n${teamForm.action}`,
          },
        ],
      };

      const created = await medplum.createResource<Communication>(communication);
      const event = buildEvent(created);
      if (event) {
        appendEvent(event);
      }
      setTeamForm(initialTeamForm);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(undefined);
    }
  }, [
    appendEvent,
    buildEvent,
    encounter.id,
    medplum,
    patientReference,
    teamForm.action,
    teamForm.name,
    teamForm.role,
    teamForm.time,
  ]);

  const handleAddOutcome = useCallback(async () => {
    if (!encounter.id) {
      showErrorNotification('Encounter missing');
      return;
    }
    if (!outcomeForm.disposition || !outcomeForm.summary.trim()) {
      showErrorNotification('Outcome disposition and summary are required');
      return;
    }

    setSaving('outcome');
    try {
      const communication: Communication = {
        resourceType: 'Communication',
        status: 'completed',
        category: [
          {
            coding: [
              {
                system: CATEGORY_SYSTEM,
                code: 'resus-outcome',
                display: 'Resuscitation Outcome',
              },
            ],
          },
        ],
        subject: patientReference,
        encounter: {
          reference: `Encounter/${encounter.id}`,
        },
        sent: toIso(outcomeForm.time),
        payload: [
          {
            contentString: `${outcomeForm.disposition.toUpperCase()}\n${outcomeForm.summary}`,
          },
        ],
      };

      const created = await medplum.createResource<Communication>(communication);
      const event = buildEvent(created);
      if (event) {
        appendEvent(event);
      }
      setOutcomeForm(initialOutcomeForm);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(undefined);
    }
  }, [
    appendEvent,
    buildEvent,
    encounter.id,
    medplum,
    outcomeForm.disposition,
    outcomeForm.summary,
    outcomeForm.time,
    patientReference,
  ]);

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconClipboardHeart size={20} />
            <Title order={3}>Resuscitation Timeline</Title>
          </Group>

          {loadingEvents ? (
            <Group justify="center" py="xl">
              <Loader />
            </Group>
          ) : events.length === 0 ? (
            <Text c="dimmed">No resuscitation events recorded yet.</Text>
          ) : (
            <Timeline active={events.length - 1} bulletSize={24} lineWidth={2}>
              {events.map((event) => (
                <Timeline.Item
                  key={event.id}
                  bullet={EVENT_ICON[event.type]}
                  title={
                    <Group justify="space-between">
                      <Text fw={600}>{event.title}</Text>
                      <Text size="xs" c="dimmed">
                        {formatTimestamp(event.timestamp)}
                      </Text>
                    </Group>
                  }
                >
                  <Text size="sm" c="dimmed">
                    {event.details}
                  </Text>
                </Timeline.Item>
              ))}
            </Timeline>
          )}
        </Stack>
      </Card>

      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder padding="lg" shadow="sm">
          <Stack gap="sm">
            <Title order={4}>Timeline Event</Title>
            <TextInput
              label="Event Title"
              value={timelineForm.title}
              onChange={(event) => setTimelineForm((prev) => ({ ...prev, title: event.currentTarget.value }))}
            />
            <Textarea
              label="Details"
              minRows={3}
              value={timelineForm.details}
              onChange={(event) => setTimelineForm((prev) => ({ ...prev, details: event.currentTarget.value }))}
            />
            <Button
              loading={saving === 'timeline'}
              onClick={() => {
                void handleAddTimelineEvent();
              }}
            >
              Add Timeline Entry
            </Button>
          </Stack>
        </Card>

        <Card withBorder padding="lg" shadow="sm">
          <Stack gap="sm">
            <Title order={4}>Medication Administration</Title>
            <TextInput
              label="Medication"
              required
              value={medForm.name}
              onChange={(event) => setMedForm((prev) => ({ ...prev, name: event.currentTarget.value }))}
            />
            <TextInput
              label="Dose / Concentration"
              value={medForm.dose}
              onChange={(event) => setMedForm((prev) => ({ ...prev, dose: event.currentTarget.value }))}
            />
            <TextInput
              label="Route"
              value={medForm.route}
              onChange={(event) => setMedForm((prev) => ({ ...prev, route: event.currentTarget.value }))}
            />
            <TextInput
              label="Administration Time"
              type="datetime-local"
              value={medForm.time}
              onChange={(event) => setMedForm((prev) => ({ ...prev, time: event.currentTarget.value }))}
            />
            <Textarea
              label="Notes"
              minRows={2}
              value={medForm.notes}
              onChange={(event) => setMedForm((prev) => ({ ...prev, notes: event.currentTarget.value }))}
            />
            <Button
              loading={saving === 'medication'}
              onClick={() => {
                void handleAddMedication();
              }}
            >
              Log Medication
            </Button>
          </Stack>
        </Card>
      </SimpleGrid>

      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder padding="lg" shadow="sm">
          <Stack gap="sm">
            <Title order={4}>Procedure Log</Title>
            <TextInput
              label="Procedure Name"
              required
              value={procedureForm.name}
              onChange={(event) => setProcedureForm((prev) => ({ ...prev, name: event.currentTarget.value }))}
            />
            <TextInput
              label="Performer"
              value={procedureForm.performer}
              onChange={(event) => setProcedureForm((prev) => ({ ...prev, performer: event.currentTarget.value }))}
            />
            <TextInput
              label="Date & Time"
              type="datetime-local"
              value={procedureForm.time}
              onChange={(event) => setProcedureForm((prev) => ({ ...prev, time: event.currentTarget.value }))}
            />
            <TextInput
              label="Outcome"
              value={procedureForm.outcome}
              onChange={(event) => setProcedureForm((prev) => ({ ...prev, outcome: event.currentTarget.value }))}
            />
            <Textarea
              label="Notes"
              minRows={2}
              value={procedureForm.notes}
              onChange={(event) => setProcedureForm((prev) => ({ ...prev, notes: event.currentTarget.value }))}
            />
            <Button
              loading={saving === 'procedure'}
              onClick={() => {
                void handleAddProcedure();
              }}
            >
              Log Procedure
            </Button>
          </Stack>
        </Card>

        <Card withBorder padding="lg" shadow="sm">
          <Stack gap="md">
            <Title order={4}>Team & Outcome</Title>
            <Text c="dimmed" size="sm">
              Capture team member actions and final disposition.
            </Text>
            <Stack gap="xs">
              <Divider label="Team Member" labelPosition="left" />
              <TextInput
                label="Name"
                value={teamForm.name}
                onChange={(event) => setTeamForm((prev) => ({ ...prev, name: event.currentTarget.value }))}
              />
              <TextInput
                label="Role"
                value={teamForm.role}
                onChange={(event) => setTeamForm((prev) => ({ ...prev, role: event.currentTarget.value }))}
              />
              <TextInput
                label="Action / Contribution"
                value={teamForm.action}
                onChange={(event) => setTeamForm((prev) => ({ ...prev, action: event.currentTarget.value }))}
              />
              <TextInput
                label="Time"
                type="datetime-local"
                value={teamForm.time}
                onChange={(event) => setTeamForm((prev) => ({ ...prev, time: event.currentTarget.value }))}
              />
              <Button
                loading={saving === 'team'}
                onClick={() => {
                  void handleAddTeamEntry();
                }}
              >
                Add Team Entry
              </Button>
            </Stack>

            <Divider label="Outcome" labelPosition="left" />
            <Select
              label="Disposition"
              placeholder="Select outcome"
              data={[
                { value: 'stabilized', label: 'Stabilized / Discharged from ED' },
                { value: 'admitted', label: 'Admitted to ward/ICU' },
                { value: 'transferred', label: 'Transferred to other facility' },
                { value: 'deceased', label: 'Deceased' },
              ]}
              value={outcomeForm.disposition}
              onChange={(value) => setOutcomeForm((prev) => ({ ...prev, disposition: value || '' }))}
            />
            <TextInput
              label="Outcome Time"
              type="datetime-local"
              value={outcomeForm.time}
              onChange={(event) => setOutcomeForm((prev) => ({ ...prev, time: event.currentTarget.value }))}
            />
            <Textarea
              label="Summary"
              minRows={3}
              value={outcomeForm.summary}
              onChange={(event) => setOutcomeForm((prev) => ({ ...prev, summary: event.currentTarget.value }))}
            />
            <Button
              loading={saving === 'outcome'}
              onClick={() => {
                void handleAddOutcome();
              }}
              color="green"
            >
              Record Outcome
            </Button>
          </Stack>
        </Card>
      </SimpleGrid>
    </Stack>
  );
}
