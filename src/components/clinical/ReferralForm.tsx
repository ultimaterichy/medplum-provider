// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Autocomplete,
  Button,
  Card,
  Checkbox,
  Group,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference, formatHumanName, getDisplayString } from '@medplum/core';
import type {
  Encounter,
  Organization,
  Patient,
  Practitioner,
  ServiceRequest,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconUserShare } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

export interface ReferralFormProps {
  /** The patient to refer */
  readonly patient: Patient;
  /** The encounter context (optional) */
  readonly encounter?: Encounter;
  /** Callback when referral is saved */
  readonly onSuccess?: (referral: ServiceRequest) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
  /** Whether to show in compact mode */
  readonly compact?: boolean;
}

type ReferralPriority = 'routine' | 'urgent' | 'stat';
type ReferralType = 'internal' | 'external';

interface ReferralFormData {
  type: ReferralType;
  priority: ReferralPriority;
  specialty: string;
  targetPractitioner: Practitioner | null;
  targetPractitionerName: string;
  targetOrganization: Organization | null;
  targetOrganizationName: string;
  reason: string;
  clinicalNotes: string;
  urgentReason: string;
  sendClinicalSummary: boolean;
  followUpRequired: boolean;
}

const PRIORITY_OPTIONS = [
  { value: 'routine', label: 'Routine' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'stat', label: 'Emergency' },
];

const REFERRAL_TYPE_OPTIONS = [
  { value: 'internal', label: 'Internal (Within Facility)' },
  { value: 'external', label: 'External (Outside Facility)' },
];

const SPECIALTIES = [
  'Cardiology',
  'Dermatology',
  'Endocrinology',
  'ENT (Otolaryngology)',
  'Gastroenterology',
  'General Surgery',
  'Gynecology',
  'Hematology',
  'Infectious Disease',
  'Internal Medicine',
  'Nephrology',
  'Neurology',
  'Obstetrics',
  'Oncology',
  'Ophthalmology',
  'Orthopedics',
  'Pediatrics',
  'Psychiatry',
  'Pulmonology',
  'Radiology',
  'Rheumatology',
  'Urology',
];

export function ReferralForm(props: ReferralFormProps): JSX.Element {
  const { patient, encounter, onSuccess, onCancel, compact } = props;

  const medplum = useMedplum();
  const [saving, setSaving] = useState(false);
  const [practitioners, setPractitioners] = useState<Practitioner[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [formData, setFormData] = useState<ReferralFormData>({
    type: 'internal',
    priority: 'routine',
    specialty: '',
    targetPractitioner: null,
    targetPractitionerName: '',
    targetOrganization: null,
    targetOrganizationName: '',
    reason: '',
    clinicalNotes: '',
    urgentReason: '',
    sendClinicalSummary: true,
    followUpRequired: true,
  });

  // Load practitioners and organizations
  useEffect(() => {
    Promise.all([
      medplum.searchResources('Practitioner', { active: 'true', _count: '200' }),
      medplum.searchResources('Organization', { active: 'true', _count: '100' }),
    ])
      .then(([pracs, orgs]) => {
        setPractitioners(pracs);
        setOrganizations(orgs);
      })
      .catch((err) => showErrorNotification(err));
  }, [medplum]);

  // Filter practitioners by specialty if selected
  const filteredPractitioners = useMemo(() => {
    // For now, return all practitioners. In a real system, you'd filter by specialty
    // based on PractitionerRole resources
    return practitioners;
  }, [practitioners]);

  // Autocomplete data for practitioners
  const practitionerOptions = useMemo(() => {
    return filteredPractitioners.map((p) => ({
      value: p.name?.[0] ? formatHumanName(p.name[0]) : getDisplayString(p),
      practitioner: p,
    }));
  }, [filteredPractitioners]);

  // Autocomplete data for organizations
  const organizationOptions = useMemo(() => {
    return organizations.map((o) => ({
      value: o.name || getDisplayString(o),
      organization: o,
    }));
  }, [organizations]);

  const handleFieldChange = useCallback(<K extends keyof ReferralFormData>(field: K, value: ReferralFormData[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }, []);

  const handlePractitionerSelect = useCallback(
    (value: string) => {
      const selected = practitioners.find(
        (p) => (p.name?.[0] ? formatHumanName(p.name[0]) : getDisplayString(p)) === value
      );
      setFormData((prev) => ({
        ...prev,
        targetPractitioner: selected || null,
        targetPractitionerName: value,
      }));
    },
    [practitioners]
  );

  const handleOrganizationSelect = useCallback(
    (value: string) => {
      const selected = organizations.find((o) => (o.name || getDisplayString(o)) === value);
      setFormData((prev) => ({
        ...prev,
        targetOrganization: selected || null,
        targetOrganizationName: value,
      }));
    },
    [organizations]
  );

  const handleSave = useCallback(async () => {
    // Validation
    if (!formData.specialty) {
      notifications.show({
        title: 'Missing Specialty',
        message: 'Please select a specialty for the referral',
        color: 'yellow',
      });
      return;
    }

    if (!formData.reason) {
      notifications.show({
        title: 'Missing Reason',
        message: 'Please provide a reason for the referral',
        color: 'yellow',
      });
      return;
    }

    if (formData.priority === 'urgent' && !formData.urgentReason) {
      notifications.show({
        title: 'Missing Urgent Reason',
        message: 'Please provide a reason for urgent priority',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const patientRef = createReference(patient);
      const encounterRef = encounter ? { reference: `Encounter/${encounter.id}` } : undefined;
      const profile = medplum.getProfile();
      const requesterRef = profile ? createReference(profile as Practitioner) : undefined;

      // Build performer reference(s)
      const performer: ServiceRequest['performer'] = [];
      if (formData.targetPractitioner) {
        performer.push(createReference(formData.targetPractitioner));
      }
      if (formData.targetOrganization) {
        performer.push(createReference(formData.targetOrganization));
      }

      // Build notes
      const noteTexts: string[] = [];
      noteTexts.push(`Reason for referral: ${formData.reason}`);
      if (formData.clinicalNotes) {
        noteTexts.push(`Clinical notes: ${formData.clinicalNotes}`);
      }
      if (formData.urgentReason) {
        noteTexts.push(`Urgent reason: ${formData.urgentReason}`);
      }
      if (formData.followUpRequired) {
        noteTexts.push('Follow-up appointment required after specialist consultation');
      }

      const serviceRequest: ServiceRequest = {
        resourceType: 'ServiceRequest',
        status: 'active',
        intent: 'order',
        category: [
          {
            coding: [
              {
                system: 'http://snomed.info/sct',
                code: '3457005',
                display: 'Patient referral',
              },
            ],
            text: 'Referral',
          },
        ],
        priority: formData.priority === 'stat' ? 'stat' : formData.priority === 'urgent' ? 'urgent' : 'routine',
        code: {
          coding: [
            {
              system: 'http://snomed.info/sct',
              code: '3457005',
              display: 'Patient referral',
            },
          ],
          text: `Referral to ${formData.specialty}`,
        },
        subject: patientRef,
        encounter: encounterRef,
        authoredOn: now,
        requester: requesterRef,
        performer: performer.length > 0 ? performer : undefined,
        reasonCode: [
          {
            text: formData.reason,
          },
        ],
        note: [
          {
            text: noteTexts.join('\n\n'),
          },
        ],
        extension: [
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/referral-specialty',
            valueString: formData.specialty,
          },
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/referral-type',
            valueCode: formData.type,
          },
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/send-clinical-summary',
            valueBoolean: formData.sendClinicalSummary,
          },
        ],
      };

      const created = await medplum.createResource(serviceRequest);

      notifications.show({
        title: 'Referral Created',
        message: `Referral to ${formData.specialty} created successfully`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.(created);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [formData, patient, encounter, medplum, onSuccess]);

  const isValid = formData.specialty && formData.reason && (formData.priority !== 'urgent' || formData.urgentReason);

  return (
    <Card shadow="sm" padding="md" radius="md" withBorder>
      <Stack gap="md">
        <Group gap="xs">
          <IconUserShare size={24} />
          <Title order={4}>Patient Referral</Title>
        </Group>

        {/* Referral Type and Priority */}
        <Group grow>
          <NativeSelect
            label="Referral Type"
            value={formData.type}
            onChange={(e) => handleFieldChange('type', e.target.value as ReferralType)}
            data={REFERRAL_TYPE_OPTIONS}
          />
          <NativeSelect
            label="Priority"
            value={formData.priority}
            onChange={(e) => handleFieldChange('priority', e.target.value as ReferralPriority)}
            data={PRIORITY_OPTIONS}
          />
        </Group>

        {/* Urgent Reason (if urgent/stat) */}
        {(formData.priority === 'urgent' || formData.priority === 'stat') && (
          <TextInput
            label="Reason for Urgency"
            placeholder="Why is this referral urgent?"
            value={formData.urgentReason}
            onChange={(e) => handleFieldChange('urgentReason', e.target.value)}
            required
          />
        )}

        {/* Specialty */}
        <NativeSelect
          label="Specialty"
          value={formData.specialty}
          onChange={(e) => handleFieldChange('specialty', e.target.value)}
          data={[{ value: '', label: 'Select specialty...' }, ...SPECIALTIES.map((s) => ({ value: s, label: s }))]}
          required
        />

        {/* Target Practitioner (for internal) */}
        {formData.type === 'internal' && (
          <Autocomplete
            label="Refer To (Practitioner)"
            placeholder="Search practitioners..."
            value={formData.targetPractitionerName}
            onChange={handlePractitionerSelect}
            data={practitionerOptions.map((o) => o.value)}
          />
        )}

        {/* Target Organization (for external) */}
        {formData.type === 'external' && (
          <>
            <Autocomplete
              label="Refer To (Hospital/Clinic)"
              placeholder="Search organizations or type name..."
              value={formData.targetOrganizationName}
              onChange={handleOrganizationSelect}
              data={organizationOptions.map((o) => o.value)}
            />
            <Text size="xs" c="dimmed">
              If the facility is not in the list, you can type the name directly.
            </Text>
          </>
        )}

        {/* Reason for Referral */}
        <Textarea
          label="Reason for Referral"
          placeholder="Describe why the patient needs to be referred..."
          value={formData.reason}
          onChange={(e) => handleFieldChange('reason', e.target.value)}
          minRows={2}
          required
        />

        {/* Clinical Notes */}
        {!compact && (
          <Textarea
            label="Clinical Summary / Notes"
            placeholder="Relevant clinical history, findings, and any other information for the specialist..."
            value={formData.clinicalNotes}
            onChange={(e) => handleFieldChange('clinicalNotes', e.target.value)}
            minRows={3}
          />
        )}

        {/* Options */}
        <Stack gap="xs">
          <Checkbox
            label="Include clinical summary with referral"
            checked={formData.sendClinicalSummary}
            onChange={(e) => handleFieldChange('sendClinicalSummary', e.currentTarget.checked)}
          />
          <Checkbox
            label="Schedule follow-up after specialist consultation"
            checked={formData.followUpRequired}
            onChange={(e) => handleFieldChange('followUpRequired', e.currentTarget.checked)}
          />
        </Stack>

        {/* Actions */}
        <Group justify="flex-end" mt="md">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button onClick={handleSave} loading={saving} disabled={!isValid}>
            Create Referral
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
