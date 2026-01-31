// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Button, Card, Divider, Group, Select, Stack, TextInput, Title } from '@mantine/core';
import type { Coverage, Patient, RelatedPerson } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconDeviceFloppy, IconUser } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { NigeriaAddressForm } from '../common/NigeriaAddressForm';
import type { InsuranceType, NigeriaAddress } from '../../types/syntelyx-emr';

export interface PatientRegistrationProps {
  /** Callback when patient is successfully created */
  readonly onSuccess?: (patient: Patient) => void;
  /** Callback when registration is cancelled */
  readonly onCancel?: () => void;
}

interface FormValues {
  firstName: string;
  middleName: string;
  lastName: string;
  gender: 'male' | 'female' | 'other' | 'unknown';
  dateOfBirth: string;
  phone: string;
  email: string;
  address: Partial<NigeriaAddress>;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelationship: string;
  insuranceType: InsuranceType;
  insuranceProvider: string;
  insurancePolicyNumber: string;
  nhiaNumber: string;
}

function generateMRN(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `MRN-${timestamp}-${random}`;
}

const initialFormValues: FormValues = {
  firstName: '',
  middleName: '',
  lastName: '',
  gender: 'unknown',
  dateOfBirth: '',
  phone: '',
  email: '',
  address: {},
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelationship: '',
  insuranceType: 'none',
  insuranceProvider: '',
  insurancePolicyNumber: '',
  nhiaNumber: '',
};

export function PatientRegistration(props: PatientRegistrationProps): JSX.Element {
  const { onSuccess, onCancel } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(false);
  const [formValues, setFormValues] = useState<FormValues>(initialFormValues);
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});

  const updateField = useCallback(<K extends keyof FormValues>(field: K, value: FormValues[K]) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    // Clear error when field is updated
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }, [errors]);

  const validate = useCallback((): boolean => {
    const newErrors: Partial<Record<keyof FormValues, string>> = {};

    if (formValues.firstName.trim().length < 2) {
      newErrors.firstName = 'First name is required';
    }
    if (formValues.lastName.trim().length < 2) {
      newErrors.lastName = 'Last name is required';
    }
    if (!formValues.phone) {
      newErrors.phone = 'Phone number is required';
    } else {
      const cleaned = formValues.phone.replace(/\D/g, '');
      if (cleaned.length < 10 || cleaned.length > 14) {
        newErrors.phone = 'Invalid phone number';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formValues]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      if (!validate()) {
        return;
      }

      setLoading(true);
      try {
        const mrn = generateMRN();

        // Build patient resource
        const patient: Patient = {
          resourceType: 'Patient',
          identifier: [
            {
              system: 'https://syntelyx-emr.com/mrn',
              value: mrn,
            },
          ],
          active: true,
          name: [
            {
              use: 'official',
              family: formValues.lastName,
              given: formValues.middleName
                ? [formValues.firstName, formValues.middleName]
                : [formValues.firstName],
            },
          ],
          gender: formValues.gender,
          birthDate: formValues.dateOfBirth || undefined,
          telecom: [
            {
              system: 'phone',
              value: formValues.phone,
              use: 'mobile',
            },
          ],
        };

        // Add email if provided
        if (formValues.email) {
          patient.telecom?.push({
            system: 'email',
            value: formValues.email,
            use: 'home',
          });
        }

        // Add address if provided
        if (formValues.address.state) {
          patient.address = [
            {
              use: 'home',
              type: 'physical',
              line: formValues.address.street ? [formValues.address.street] : undefined,
              city: formValues.address.city || formValues.address.lga,
              state: formValues.address.state,
              country: 'Nigeria',
            },
          ];
        }

        // Add NHIA number if provided
        if (formValues.nhiaNumber) {
          patient.identifier?.push({
            system: 'https://nhia.gov.ng/beneficiary',
            value: formValues.nhiaNumber,
          });
        }

        // Create the patient
        const createdPatient = await medplum.createResource(patient);

        // Create emergency contact as RelatedPerson if provided
        if (formValues.emergencyContactName && formValues.emergencyContactPhone) {
          const relatedPerson: RelatedPerson = {
            resourceType: 'RelatedPerson',
            patient: {
              reference: `Patient/${createdPatient.id}`,
            },
            active: true,
            name: [
              {
                text: formValues.emergencyContactName,
              },
            ],
            telecom: [
              {
                system: 'phone',
                value: formValues.emergencyContactPhone,
                use: 'mobile',
              },
            ],
            relationship: formValues.emergencyContactRelationship
              ? [
                  {
                    coding: [
                      {
                        system: 'http://terminology.hl7.org/CodeSystem/v3-RoleCode',
                        code: 'ECON',
                        display: 'Emergency Contact',
                      },
                    ],
                    text: formValues.emergencyContactRelationship,
                  },
                ]
              : undefined,
          };

          await medplum.createResource(relatedPerson);
        }

        // Create Coverage if insurance is provided
        if (formValues.insuranceType !== 'none' && formValues.insurancePolicyNumber) {
          const coverage: Coverage = {
            resourceType: 'Coverage',
            status: 'active',
            beneficiary: {
              reference: `Patient/${createdPatient.id}`,
            },
            subscriberId: formValues.insurancePolicyNumber,
            type: {
              coding: [
                {
                  system: 'https://syntelyx-emr.com/insurance-type',
                  code: formValues.insuranceType,
                  display:
                    formValues.insuranceType === 'nhia'
                      ? 'NHIA'
                      : formValues.insuranceType === 'hmo'
                        ? 'HMO'
                        : 'Private Insurance',
                },
              ],
            },
            payor: formValues.insuranceProvider
              ? [
                  {
                    display: formValues.insuranceProvider,
                  },
                ]
              : [],
          };

          await medplum.createResource(coverage);
        }

        onSuccess?.(createdPatient);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoading(false);
      }
    },
    [formValues, medplum, onSuccess, validate]
  );

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="lg">
        {/* Personal Information */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Group gap="xs">
              <IconUser size={20} />
              <Title order={4}>Personal Information</Title>
            </Group>

            <Group grow>
              <TextInput
                label="First Name"
                placeholder="Enter first name"
                required
                value={formValues.firstName}
                onChange={(e) => updateField('firstName', e.target.value)}
                error={errors.firstName}
              />
              <TextInput
                label="Middle Name"
                placeholder="Enter middle name (optional)"
                value={formValues.middleName}
                onChange={(e) => updateField('middleName', e.target.value)}
              />
              <TextInput
                label="Last Name"
                placeholder="Enter last name"
                required
                value={formValues.lastName}
                onChange={(e) => updateField('lastName', e.target.value)}
                error={errors.lastName}
              />
            </Group>

            <Group grow>
              <Select
                label="Gender"
                placeholder="Select gender"
                required
                data={[
                  { value: 'male', label: 'Male' },
                  { value: 'female', label: 'Female' },
                  { value: 'other', label: 'Other' },
                  { value: 'unknown', label: 'Unknown' },
                ]}
                value={formValues.gender}
                onChange={(value) => updateField('gender', (value as FormValues['gender']) || 'unknown')}
              />
              <TextInput
                label="Date of Birth"
                placeholder="YYYY-MM-DD"
                type="date"
                value={formValues.dateOfBirth}
                onChange={(e) => updateField('dateOfBirth', e.target.value)}
              />
            </Group>
          </Stack>
        </Card>

        {/* Contact Information */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Title order={4}>Contact Information</Title>

            <Group grow>
              <TextInput
                label="Phone Number"
                placeholder="+234 XXX XXX XXXX"
                required
                value={formValues.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                error={errors.phone}
              />
              <TextInput
                label="Email"
                placeholder="email@example.com"
                type="email"
                value={formValues.email}
                onChange={(e) => updateField('email', e.target.value)}
              />
            </Group>

            <Divider label="Address" labelPosition="left" />

            <NigeriaAddressForm
              value={formValues.address}
              onChange={(address) => updateField('address', address)}
            />
          </Stack>
        </Card>

        {/* Emergency Contact */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Title order={4}>Emergency Contact</Title>

            <Group grow>
              <TextInput
                label="Contact Name"
                placeholder="Enter name"
                value={formValues.emergencyContactName}
                onChange={(e) => updateField('emergencyContactName', e.target.value)}
              />
              <TextInput
                label="Contact Phone"
                placeholder="+234 XXX XXX XXXX"
                value={formValues.emergencyContactPhone}
                onChange={(e) => updateField('emergencyContactPhone', e.target.value)}
              />
              <TextInput
                label="Relationship"
                placeholder="e.g., Spouse, Parent, Sibling"
                value={formValues.emergencyContactRelationship}
                onChange={(e) => updateField('emergencyContactRelationship', e.target.value)}
              />
            </Group>
          </Stack>
        </Card>

        {/* Insurance Information */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Title order={4}>Insurance Information</Title>

            <Select
              label="Insurance Type"
              placeholder="Select insurance type"
              data={[
                { value: 'none', label: 'No Insurance (Self-Pay)' },
                { value: 'nhia', label: 'NHIA' },
                { value: 'hmo', label: 'HMO' },
                { value: 'private', label: 'Private Insurance' },
              ]}
              value={formValues.insuranceType}
              onChange={(value) => updateField('insuranceType', (value as InsuranceType) || 'none')}
            />

            {formValues.insuranceType !== 'none' && (
              <Group grow>
                <TextInput
                  label="Insurance Provider"
                  placeholder="Enter provider name"
                  value={formValues.insuranceProvider}
                  onChange={(e) => updateField('insuranceProvider', e.target.value)}
                />
                <TextInput
                  label="Policy Number"
                  placeholder="Enter policy number"
                  value={formValues.insurancePolicyNumber}
                  onChange={(e) => updateField('insurancePolicyNumber', e.target.value)}
                />
              </Group>
            )}

            {formValues.insuranceType === 'nhia' && (
              <TextInput
                label="NHIA Beneficiary Number"
                placeholder="Enter NHIA number"
                value={formValues.nhiaNumber}
                onChange={(e) => updateField('nhiaNumber', e.target.value)}
              />
            )}
          </Stack>
        </Card>

        {/* Form Actions */}
        <Group justify="flex-end">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={loading}>
              Cancel
            </Button>
          )}
          <Button type="submit" loading={loading} leftSection={<IconDeviceFloppy size={16} />}>
            Register Patient
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
