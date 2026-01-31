// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Accordion,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { createReference } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconDeviceFloppy, IconUser } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

interface PatientFormData {
  // Personal Information
  firstName: string;
  middleName: string;
  lastName: string;
  dob: string;
  gender: string;
  maritalStatus: string;
  occupation: string;
  religion: string;
  tribe: string;

  // Contact Information
  phone: string;
  altPhone: string;
  email: string;
  street: string;
  city: string;
  state: string;
  lga: string;

  // Emergency Contact
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  emergencyAddress: string;

  // Insurance
  insuranceType: string;
  nhiaNumber: string;
  hmoProvider: string;
  hmoId: string;
  privateInsuranceProvider: string;
  privateInsurancePolicy: string;

  // Medical History
  bloodGroup: string;
  genotype: string;
  allergies: string;
  currentMedications: string;
  chronicConditions: string[];
  previousSurgeries: string;
  familyHistory: string[];

  // Lifestyle
  smokingStatus: string;
  alcoholUse: string;

  // Consent
  consentTreatment: boolean;
  consentData: boolean;
}

const initialFormData: PatientFormData = {
  firstName: '',
  middleName: '',
  lastName: '',
  dob: '',
  gender: '',
  maritalStatus: '',
  occupation: '',
  religion: '',
  tribe: '',
  phone: '',
  altPhone: '',
  email: '',
  street: '',
  city: '',
  state: '',
  lga: '',
  emergencyName: '',
  emergencyRelationship: '',
  emergencyPhone: '',
  emergencyAddress: '',
  insuranceType: 'none',
  nhiaNumber: '',
  hmoProvider: '',
  hmoId: '',
  privateInsuranceProvider: '',
  privateInsurancePolicy: '',
  bloodGroup: '',
  genotype: '',
  allergies: '',
  currentMedications: '',
  chronicConditions: [],
  previousSurgeries: '',
  familyHistory: [],
  smokingStatus: '',
  alcoholUse: '',
  consentTreatment: false,
  consentData: false,
};

const NIGERIA_STATES = [
  '',
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'FCT (Abuja)',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
];

const CHRONIC_CONDITIONS = [
  { value: 'hypertension', label: 'Hypertension' },
  { value: 'diabetes', label: 'Diabetes' },
  { value: 'asthma', label: 'Asthma' },
  { value: 'heart-disease', label: 'Heart Disease' },
  { value: 'sickle-cell', label: 'Sickle Cell Disease' },
  { value: 'hiv', label: 'HIV/AIDS' },
  { value: 'hepatitis', label: 'Hepatitis' },
  { value: 'tuberculosis', label: 'Tuberculosis (TB)' },
  { value: 'epilepsy', label: 'Epilepsy' },
  { value: 'kidney-disease', label: 'Kidney Disease' },
  { value: 'cancer', label: 'Cancer' },
];

const FAMILY_CONDITIONS = [
  { value: 'hypertension', label: 'Hypertension' },
  { value: 'diabetes', label: 'Diabetes' },
  { value: 'heart-disease', label: 'Heart Disease' },
  { value: 'sickle-cell', label: 'Sickle Cell' },
  { value: 'cancer', label: 'Cancer' },
  { value: 'mental-illness', label: 'Mental Illness' },
];

export interface PatientRegistrationFormProps {
  readonly onSuccess: (patient: Patient) => void;
}

export function PatientRegistrationForm(props: PatientRegistrationFormProps): JSX.Element {
  const { onSuccess } = props;
  const medplum = useMedplum();
  const [formData, setFormData] = useState<PatientFormData>(initialFormData);
  const [loading, setLoading] = useState(false);

  const updateField = useCallback(<K extends keyof PatientFormData>(field: K, value: PatientFormData[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }, []);

  const toggleArrayField = useCallback((field: 'chronicConditions' | 'familyHistory', value: string) => {
    setFormData((prev) => {
      const current = prev[field];
      if (current.includes(value)) {
        return { ...prev, [field]: current.filter((v) => v !== value) };
      }
      return { ...prev, [field]: [...current, value] };
    });
  }, []);

  const handleSubmit = useCallback(async () => {
    // Validation
    if (!formData.firstName.trim() || !formData.lastName.trim()) {
      showErrorNotification('First name and surname are required');
      return;
    }
    if (!formData.phone.trim()) {
      showErrorNotification('Phone number is required');
      return;
    }
    if (!formData.dob) {
      showErrorNotification('Date of birth is required');
      return;
    }
    if (!formData.gender) {
      showErrorNotification('Gender is required');
      return;
    }
    if (!formData.state) {
      showErrorNotification('State is required');
      return;
    }
    if (!formData.emergencyName.trim() || !formData.emergencyPhone.trim()) {
      showErrorNotification('Emergency contact name and phone are required');
      return;
    }
    if (!formData.consentTreatment || !formData.consentData) {
      showErrorNotification('Please provide consent to continue');
      return;
    }

    setLoading(true);
    try {
      // Create Patient resource
      const patient: Patient = {
        resourceType: 'Patient',
        active: true,
        name: [
          {
            use: 'official',
            family: formData.lastName,
            given: formData.middleName ? [formData.firstName, formData.middleName] : [formData.firstName],
          },
        ],
        birthDate: formData.dob,
        gender: formData.gender as Patient['gender'],
        telecom: [
          { system: 'phone', value: formData.phone, use: 'mobile' },
          ...(formData.altPhone ? [{ system: 'phone' as const, value: formData.altPhone, use: 'home' as const }] : []),
          ...(formData.email ? [{ system: 'email' as const, value: formData.email }] : []),
        ],
        address: [
          {
            use: 'home',
            line: formData.street ? [formData.street] : undefined,
            city: formData.city || undefined,
            state: formData.state || undefined,
            country: 'Nigeria',
          },
        ],
        maritalStatus: formData.maritalStatus
          ? {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v3-MaritalStatus',
                  code: formData.maritalStatus,
                },
              ],
            }
          : undefined,
        contact: [
          {
            relationship: [
              {
                coding: [
                  {
                    system: 'http://terminology.hl7.org/CodeSystem/v2-0131',
                    code: 'EP',
                    display: 'Emergency contact person',
                  },
                ],
                text: formData.emergencyRelationship || 'Emergency Contact',
              },
            ],
            name: { text: formData.emergencyName },
            telecom: [{ system: 'phone', value: formData.emergencyPhone }],
            address: formData.emergencyAddress ? { text: formData.emergencyAddress } : undefined,
          },
        ],
      };

      // Add NHIA identifier if provided
      if (formData.nhiaNumber) {
        patient.identifier = [
          {
            type: {
              coding: [
                {
                  system: 'https://syntelyx-emr.com/CodeSystem/identifier-type',
                  code: 'NHIA',
                  display: 'National Health Insurance Authority Number',
                },
              ],
            },
            system: 'https://syntelyx-emr.com/nhia',
            value: formData.nhiaNumber,
          },
        ];
      }

      const createdPatient = await medplum.createResource(patient);

      // Create blood group observation if provided
      if (formData.bloodGroup && formData.bloodGroup !== 'unknown') {
        await medplum.createResource({
          resourceType: 'Observation',
          status: 'final',
          subject: createReference(createdPatient),
          code: {
            coding: [{ system: 'http://loinc.org', code: '882-1', display: 'ABO and Rh group [Type] in Blood' }],
            text: 'Blood Group',
          },
          valueCodeableConcept: { text: formData.bloodGroup },
        });
      }

      // Create genotype observation if provided
      if (formData.genotype && formData.genotype !== 'unknown') {
        await medplum.createResource({
          resourceType: 'Observation',
          status: 'final',
          subject: createReference(createdPatient),
          code: {
            coding: [
              { system: 'https://syntelyx-emr.com/CodeSystem/observation-codes', code: 'genotype', display: 'Hemoglobin Genotype' },
            ],
            text: 'Genotype',
          },
          valueCodeableConcept: { text: formData.genotype },
        });
      }

      // Create allergies if provided
      if (formData.allergies.trim()) {
        await medplum.createResource({
          resourceType: 'AllergyIntolerance',
          patient: createReference(createdPatient),
          clinicalStatus: {
            coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }],
          },
          code: { text: formData.allergies },
        });
      }

      // Create chronic conditions
      for (const condition of formData.chronicConditions) {
        const conditionLabel = CHRONIC_CONDITIONS.find((c) => c.value === condition)?.label || condition;
        await medplum.createResource({
          resourceType: 'Condition',
          subject: createReference(createdPatient),
          clinicalStatus: {
            coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }],
          },
          code: { text: conditionLabel },
        });
      }

      // Create coverage if insurance provided
      if (formData.insuranceType !== 'none') {
        const coverage: any = {
          resourceType: 'Coverage',
          status: 'active',
          beneficiary: createReference(createdPatient),
          relationship: {
            coding: [{ system: 'http://terminology.hl7.org/CodeSystem/subscriber-relationship', code: 'self' }],
          },
        };

        if (formData.insuranceType === 'nhia') {
          coverage.type = { coding: [{ system: 'https://syntelyx-emr.com/CodeSystem/coverage-type', code: 'nhia', display: 'NHIA' }] };
          coverage.subscriberId = formData.nhiaNumber;
        } else if (formData.insuranceType === 'hmo') {
          coverage.type = { coding: [{ system: 'https://syntelyx-emr.com/CodeSystem/coverage-type', code: 'hmo', display: 'HMO' }] };
          coverage.payor = formData.hmoProvider ? [{ display: formData.hmoProvider }] : undefined;
          coverage.subscriberId = formData.hmoId;
        } else if (formData.insuranceType === 'private') {
          coverage.type = { coding: [{ system: 'https://syntelyx-emr.com/CodeSystem/coverage-type', code: 'private', display: 'Private' }] };
          coverage.payor = formData.privateInsuranceProvider ? [{ display: formData.privateInsuranceProvider }] : undefined;
          coverage.subscriberId = formData.privateInsurancePolicy;
        }

        await medplum.createResource(coverage);
      }

      // Create consent
      await medplum.createResource({
        resourceType: 'Consent',
        status: 'active',
        patient: createReference(createdPatient),
        scope: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/consentscope', code: 'treatment' }] },
        category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/consentcategorycodes', code: 'medical' }] }],
        dateTime: new Date().toISOString(),
        policyRule: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
              code: 'OPTIN',
              display: 'opt-in',
            },
          ],
        },
      });

      onSuccess(createdPatient);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [formData, medplum, onSuccess]);

  return (
    <Stack gap="lg">
      <Group gap="sm">
        <IconUser size={28} />
        <Title order={2}>Patient Registration</Title>
      </Group>

      <Accordion defaultValue={['personal', 'contact', 'emergency']} multiple variant="separated">
        {/* Personal Information */}
        <Accordion.Item value="personal">
          <Accordion.Control>
            <Text fw={600}>Personal Information</Text>
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="md">
              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <TextInput
                  label="First Name"
                  required
                  value={formData.firstName}
                  onChange={(e) => updateField('firstName', e.target.value)}
                />
                <TextInput
                  label="Middle Name"
                  value={formData.middleName}
                  onChange={(e) => updateField('middleName', e.target.value)}
                />
                <TextInput
                  label="Surname"
                  required
                  value={formData.lastName}
                  onChange={(e) => updateField('lastName', e.target.value)}
                />
              </SimpleGrid>

              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <TextInput
                  label="Date of Birth"
                  type="date"
                  required
                  value={formData.dob}
                  onChange={(e) => updateField('dob', e.target.value)}
                />
                <NativeSelect
                  label="Gender"
                  required
                  value={formData.gender}
                  onChange={(e) => updateField('gender', e.target.value)}
                  data={['', 'male', 'female', 'other', 'unknown']}
                />
                <NativeSelect
                  label="Marital Status"
                  value={formData.maritalStatus}
                  onChange={(e) => updateField('maritalStatus', e.target.value)}
                  data={[
                    { value: '', label: 'Select...' },
                    { value: 'S', label: 'Single' },
                    { value: 'M', label: 'Married' },
                    { value: 'D', label: 'Divorced' },
                    { value: 'W', label: 'Widowed' },
                  ]}
                />
              </SimpleGrid>

              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <TextInput
                  label="Occupation"
                  value={formData.occupation}
                  onChange={(e) => updateField('occupation', e.target.value)}
                />
                <NativeSelect
                  label="Religion"
                  value={formData.religion}
                  onChange={(e) => updateField('religion', e.target.value)}
                  data={[
                    { value: '', label: 'Select...' },
                    { value: 'christianity', label: 'Christianity' },
                    { value: 'islam', label: 'Islam' },
                    { value: 'traditional', label: 'Traditional' },
                    { value: 'other', label: 'Other' },
                  ]}
                />
                <TextInput
                  label="Tribe/Ethnicity"
                  value={formData.tribe}
                  onChange={(e) => updateField('tribe', e.target.value)}
                />
              </SimpleGrid>
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>

        {/* Contact Information */}
        <Accordion.Item value="contact">
          <Accordion.Control>
            <Text fw={600}>Contact Information</Text>
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="md">
              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <TextInput
                  label="Phone Number"
                  placeholder="+234 XXX XXX XXXX"
                  required
                  value={formData.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                />
                <TextInput
                  label="Alternative Phone"
                  placeholder="+234 XXX XXX XXXX"
                  value={formData.altPhone}
                  onChange={(e) => updateField('altPhone', e.target.value)}
                />
                <TextInput
                  label="Email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => updateField('email', e.target.value)}
                />
              </SimpleGrid>

              <TextInput
                label="Street Address"
                value={formData.street}
                onChange={(e) => updateField('street', e.target.value)}
              />

              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <TextInput
                  label="City / Town"
                  value={formData.city}
                  onChange={(e) => updateField('city', e.target.value)}
                />
                <NativeSelect
                  label="State"
                  required
                  value={formData.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  data={NIGERIA_STATES}
                />
                <TextInput
                  label="LGA"
                  value={formData.lga}
                  onChange={(e) => updateField('lga', e.target.value)}
                />
              </SimpleGrid>
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>

        {/* Emergency Contact */}
        <Accordion.Item value="emergency">
          <Accordion.Control>
            <Text fw={600}>Next of Kin / Emergency Contact</Text>
          </Accordion.Control>
          <Accordion.Panel>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput
                label="Full Name"
                required
                value={formData.emergencyName}
                onChange={(e) => updateField('emergencyName', e.target.value)}
              />
              <NativeSelect
                label="Relationship"
                required
                value={formData.emergencyRelationship}
                onChange={(e) => updateField('emergencyRelationship', e.target.value)}
                data={[
                  { value: '', label: 'Select...' },
                  { value: 'Spouse', label: 'Spouse' },
                  { value: 'Parent', label: 'Parent' },
                  { value: 'Child', label: 'Child' },
                  { value: 'Sibling', label: 'Sibling' },
                  { value: 'Other Relative', label: 'Other Relative' },
                  { value: 'Friend', label: 'Friend' },
                ]}
              />
              <TextInput
                label="Phone Number"
                placeholder="+234 XXX XXX XXXX"
                required
                value={formData.emergencyPhone}
                onChange={(e) => updateField('emergencyPhone', e.target.value)}
              />
              <TextInput
                label="Address"
                value={formData.emergencyAddress}
                onChange={(e) => updateField('emergencyAddress', e.target.value)}
              />
            </SimpleGrid>
          </Accordion.Panel>
        </Accordion.Item>

        {/* Insurance Information */}
        <Accordion.Item value="insurance">
          <Accordion.Control>
            <Text fw={600}>Insurance Information</Text>
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="md">
              <NativeSelect
                label="Insurance Type"
                value={formData.insuranceType}
                onChange={(e) => updateField('insuranceType', e.target.value)}
                data={[
                  { value: 'none', label: 'No Insurance (Self Pay)' },
                  { value: 'nhia', label: 'NHIA (National Health Insurance Authority)' },
                  { value: 'hmo', label: 'HMO' },
                  { value: 'private', label: 'Private Insurance' },
                ]}
              />

              {formData.insuranceType === 'nhia' && (
                <TextInput
                  label="NHIA Number"
                  value={formData.nhiaNumber}
                  onChange={(e) => updateField('nhiaNumber', e.target.value)}
                />
              )}

              {formData.insuranceType === 'hmo' && (
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput
                    label="HMO Provider"
                    value={formData.hmoProvider}
                    onChange={(e) => updateField('hmoProvider', e.target.value)}
                  />
                  <TextInput
                    label="HMO ID / Policy Number"
                    value={formData.hmoId}
                    onChange={(e) => updateField('hmoId', e.target.value)}
                  />
                </SimpleGrid>
              )}

              {formData.insuranceType === 'private' && (
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput
                    label="Insurance Company"
                    value={formData.privateInsuranceProvider}
                    onChange={(e) => updateField('privateInsuranceProvider', e.target.value)}
                  />
                  <TextInput
                    label="Policy Number"
                    value={formData.privateInsurancePolicy}
                    onChange={(e) => updateField('privateInsurancePolicy', e.target.value)}
                  />
                </SimpleGrid>
              )}
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>

        {/* Medical History */}
        <Accordion.Item value="medical">
          <Accordion.Control>
            <Text fw={600}>Medical History</Text>
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="md">
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <NativeSelect
                  label="Blood Group"
                  value={formData.bloodGroup}
                  onChange={(e) => updateField('bloodGroup', e.target.value)}
                  data={['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']}
                />
                <NativeSelect
                  label="Genotype"
                  value={formData.genotype}
                  onChange={(e) => updateField('genotype', e.target.value)}
                  data={['', 'AA', 'AS', 'SS', 'AC', 'SC', 'Unknown']}
                />
              </SimpleGrid>

              <Textarea
                label="Known Allergies"
                placeholder="List any allergies to drugs, food, or other substances"
                value={formData.allergies}
                onChange={(e) => updateField('allergies', e.target.value)}
                minRows={2}
              />

              <Textarea
                label="Current Medications"
                placeholder="List current medications with dosage"
                value={formData.currentMedications}
                onChange={(e) => updateField('currentMedications', e.target.value)}
                minRows={2}
              />

              <div>
                <Text size="sm" fw={500} mb="xs">
                  Chronic Conditions
                </Text>
                <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }}>
                  {CHRONIC_CONDITIONS.map((condition) => (
                    <Checkbox
                      key={condition.value}
                      label={condition.label}
                      checked={formData.chronicConditions.includes(condition.value)}
                      onChange={() => toggleArrayField('chronicConditions', condition.value)}
                    />
                  ))}
                </SimpleGrid>
              </div>

              <Textarea
                label="Previous Surgeries"
                placeholder="List any previous surgeries"
                value={formData.previousSurgeries}
                onChange={(e) => updateField('previousSurgeries', e.target.value)}
                minRows={2}
              />

              <div>
                <Text size="sm" fw={500} mb="xs">
                  Family Medical History
                </Text>
                <SimpleGrid cols={{ base: 2, sm: 3 }}>
                  {FAMILY_CONDITIONS.map((condition) => (
                    <Checkbox
                      key={condition.value}
                      label={condition.label}
                      checked={formData.familyHistory.includes(condition.value)}
                      onChange={() => toggleArrayField('familyHistory', condition.value)}
                    />
                  ))}
                </SimpleGrid>
              </div>
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>

        {/* Lifestyle */}
        <Accordion.Item value="lifestyle">
          <Accordion.Control>
            <Text fw={600}>Lifestyle</Text>
          </Accordion.Control>
          <Accordion.Panel>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <NativeSelect
                label="Smoking Status"
                value={formData.smokingStatus}
                onChange={(e) => updateField('smokingStatus', e.target.value)}
                data={[
                  { value: '', label: 'Select...' },
                  { value: 'never', label: 'Never smoked' },
                  { value: 'former', label: 'Former smoker' },
                  { value: 'current', label: 'Current smoker' },
                ]}
              />
              <NativeSelect
                label="Alcohol Use"
                value={formData.alcoholUse}
                onChange={(e) => updateField('alcoholUse', e.target.value)}
                data={[
                  { value: '', label: 'Select...' },
                  { value: 'never', label: 'Never' },
                  { value: 'occasionally', label: 'Occasionally' },
                  { value: 'regularly', label: 'Regularly' },
                ]}
              />
            </SimpleGrid>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>

      {/* Consent */}
      <Card withBorder padding="lg">
        <Stack gap="md">
          <Text fw={600}>Consent</Text>
          <Checkbox
            label="I consent to receive medical treatment at this facility and understand that I am responsible for providing accurate health information."
            checked={formData.consentTreatment}
            onChange={(e) => updateField('consentTreatment', e.target.checked)}
            required
          />
          <Checkbox
            label="I consent to my health information being stored and used for my medical care."
            checked={formData.consentData}
            onChange={(e) => updateField('consentData', e.target.checked)}
            required
          />
        </Stack>
      </Card>

      <Divider />

      <Group justify="flex-end">
        <Button
          size="lg"
          leftSection={<IconDeviceFloppy size={20} />}
          loading={loading}
          onClick={handleSubmit}
          disabled={!formData.consentTreatment || !formData.consentData}
        >
          Register Patient
        </Button>
      </Group>
    </Stack>
  );
}
