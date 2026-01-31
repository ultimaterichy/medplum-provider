// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { showNotification } from '@mantine/notifications';
import { normalizeErrorString } from '@medplum/core';
import type { Questionnaire, QuestionnaireResponse } from '@medplum/fhirtypes';
import { Document, Loading, QuestionnaireForm, useMedplum, useMedplumProfile } from '@medplum/react';
import { useCallback } from 'react';
import type { JSX } from 'react';
import { useNavigate } from 'react-router';
import { onboardPatient } from '../../utils/intake-form';

export function IntakeFormPage(): JSX.Element {
  const navigate = useNavigate();
  const medplum = useMedplum();
  const profile = useMedplumProfile();

  const handleOnSubmit = useCallback(
    async (response: QuestionnaireResponse) => {
      if (!questionnaire || !profile) {
        return;
      }
      try {
        const patient = await onboardPatient(medplum, questionnaire, response);
        navigate(`/Patient/${patient.id}/timeline`)?.catch(console.error);
      } catch (error) {
        showNotification({
          color: 'red',
          message: normalizeErrorString(error),
          autoClose: false,
        });
      }
    },
    [medplum, navigate, profile]
  );

  if (!questionnaire) {
    return <Loading />;
  }

  return (
    <Document width={800}>
      <QuestionnaireForm questionnaire={questionnaire} onSubmit={handleOnSubmit} />
    </Document>
  );
}

/**
 * Nigeria-specific Patient Intake Questionnaire
 * Collects demographics, contact info, insurance, and medical history
 * adapted for Nigerian healthcare context.
 */
const questionnaire: Questionnaire = {
  resourceType: 'Questionnaire',
  status: 'active',
  title: 'Patient Registration Form',
  url: 'https://syntelyx-emr.com/Questionnaire/patient-intake',
  name: 'patient-intake-nigeria',
  item: [
    {
      linkId: 'patient-demographics',
      text: 'Patient Information',
      type: 'group',
      item: [
        {
          linkId: 'first-name',
          text: 'First Name',
          type: 'string',
          required: true,
        },
        {
          linkId: 'middle-name',
          text: 'Middle Name',
          type: 'string',
        },
        {
          linkId: 'last-name',
          text: 'Surname',
          type: 'string',
          required: true,
        },
        {
          linkId: 'dob',
          text: 'Date of Birth',
          type: 'date',
          required: true,
        },
        {
          linkId: 'gender-identity',
          text: 'Gender',
          type: 'choice',
          answerValueSet: 'http://hl7.org/fhir/ValueSet/administrative-gender',
          required: true,
        },
        {
          linkId: 'marital-status',
          text: 'Marital Status',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'S', display: 'Single' } },
            { valueCoding: { code: 'M', display: 'Married' } },
            { valueCoding: { code: 'D', display: 'Divorced' } },
            { valueCoding: { code: 'W', display: 'Widowed' } },
          ],
        },
        {
          linkId: 'occupation',
          text: 'Occupation',
          type: 'string',
        },
        {
          linkId: 'religion',
          text: 'Religion',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'christianity', display: 'Christianity' } },
            { valueCoding: { code: 'islam', display: 'Islam' } },
            { valueCoding: { code: 'traditional', display: 'Traditional' } },
            { valueCoding: { code: 'other', display: 'Other' } },
          ],
        },
        {
          linkId: 'tribe',
          text: 'Tribe/Ethnicity',
          type: 'string',
        },
      ],
    },
    {
      linkId: 'contact-information',
      text: 'Contact Information',
      type: 'group',
      item: [
        {
          linkId: 'phone',
          text: 'Phone Number',
          type: 'string',
          required: true,
        },
        {
          linkId: 'alt-phone',
          text: 'Alternative Phone',
          type: 'string',
        },
        {
          linkId: 'email',
          text: 'Email Address',
          type: 'string',
        },
        {
          linkId: 'street',
          text: 'Street Address',
          type: 'string',
        },
        {
          linkId: 'city',
          text: 'City / Town',
          type: 'string',
        },
        {
          linkId: 'state',
          text: 'State',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'Abia', display: 'Abia' } },
            { valueCoding: { code: 'Adamawa', display: 'Adamawa' } },
            { valueCoding: { code: 'Akwa Ibom', display: 'Akwa Ibom' } },
            { valueCoding: { code: 'Anambra', display: 'Anambra' } },
            { valueCoding: { code: 'Bauchi', display: 'Bauchi' } },
            { valueCoding: { code: 'Bayelsa', display: 'Bayelsa' } },
            { valueCoding: { code: 'Benue', display: 'Benue' } },
            { valueCoding: { code: 'Borno', display: 'Borno' } },
            { valueCoding: { code: 'Cross River', display: 'Cross River' } },
            { valueCoding: { code: 'Delta', display: 'Delta' } },
            { valueCoding: { code: 'Ebonyi', display: 'Ebonyi' } },
            { valueCoding: { code: 'Edo', display: 'Edo' } },
            { valueCoding: { code: 'Ekiti', display: 'Ekiti' } },
            { valueCoding: { code: 'Enugu', display: 'Enugu' } },
            { valueCoding: { code: 'FCT', display: 'FCT (Abuja)' } },
            { valueCoding: { code: 'Gombe', display: 'Gombe' } },
            { valueCoding: { code: 'Imo', display: 'Imo' } },
            { valueCoding: { code: 'Jigawa', display: 'Jigawa' } },
            { valueCoding: { code: 'Kaduna', display: 'Kaduna' } },
            { valueCoding: { code: 'Kano', display: 'Kano' } },
            { valueCoding: { code: 'Katsina', display: 'Katsina' } },
            { valueCoding: { code: 'Kebbi', display: 'Kebbi' } },
            { valueCoding: { code: 'Kogi', display: 'Kogi' } },
            { valueCoding: { code: 'Kwara', display: 'Kwara' } },
            { valueCoding: { code: 'Lagos', display: 'Lagos' } },
            { valueCoding: { code: 'Nasarawa', display: 'Nasarawa' } },
            { valueCoding: { code: 'Niger', display: 'Niger' } },
            { valueCoding: { code: 'Ogun', display: 'Ogun' } },
            { valueCoding: { code: 'Ondo', display: 'Ondo' } },
            { valueCoding: { code: 'Osun', display: 'Osun' } },
            { valueCoding: { code: 'Oyo', display: 'Oyo' } },
            { valueCoding: { code: 'Plateau', display: 'Plateau' } },
            { valueCoding: { code: 'Rivers', display: 'Rivers' } },
            { valueCoding: { code: 'Sokoto', display: 'Sokoto' } },
            { valueCoding: { code: 'Taraba', display: 'Taraba' } },
            { valueCoding: { code: 'Yobe', display: 'Yobe' } },
            { valueCoding: { code: 'Zamfara', display: 'Zamfara' } },
          ],
          required: true,
        },
        {
          linkId: 'lga',
          text: 'Local Government Area (LGA)',
          type: 'string',
        },
      ],
    },
    {
      linkId: 'emergency-contact',
      text: 'Next of Kin / Emergency Contact',
      type: 'group',
      item: [
        {
          linkId: 'emergency-contact-name',
          text: 'Full Name',
          type: 'string',
          required: true,
        },
        {
          linkId: 'emergency-contact-relationship',
          text: 'Relationship',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'spouse', display: 'Spouse' } },
            { valueCoding: { code: 'parent', display: 'Parent' } },
            { valueCoding: { code: 'child', display: 'Child' } },
            { valueCoding: { code: 'sibling', display: 'Sibling' } },
            { valueCoding: { code: 'other', display: 'Other Relative' } },
            { valueCoding: { code: 'friend', display: 'Friend' } },
          ],
          required: true,
        },
        {
          linkId: 'emergency-contact-phone',
          text: 'Phone Number',
          type: 'string',
          required: true,
        },
        {
          linkId: 'emergency-contact-address',
          text: 'Address',
          type: 'string',
        },
      ],
    },
    {
      linkId: 'insurance-information',
      text: 'Insurance Information',
      type: 'group',
      item: [
        {
          linkId: 'insurance-type',
          text: 'Insurance Type',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'none', display: 'No Insurance (Self Pay)' } },
            { valueCoding: { code: 'nhia', display: 'NHIA (National Health Insurance Authority)' } },
            { valueCoding: { code: 'hmo', display: 'HMO' } },
            { valueCoding: { code: 'private', display: 'Private Insurance' } },
          ],
        },
        {
          linkId: 'nhia-number',
          text: 'NHIA Number',
          type: 'string',
          enableWhen: [
            {
              question: 'insurance-type',
              operator: '=',
              answerCoding: { code: 'nhia' },
            },
          ],
        },
        {
          linkId: 'hmo-provider',
          text: 'HMO Provider Name',
          type: 'string',
          enableWhen: [
            {
              question: 'insurance-type',
              operator: '=',
              answerCoding: { code: 'hmo' },
            },
          ],
        },
        {
          linkId: 'hmo-id',
          text: 'HMO ID / Policy Number',
          type: 'string',
          enableWhen: [
            {
              question: 'insurance-type',
              operator: '=',
              answerCoding: { code: 'hmo' },
            },
          ],
        },
        {
          linkId: 'private-insurance-provider',
          text: 'Insurance Company',
          type: 'string',
          enableWhen: [
            {
              question: 'insurance-type',
              operator: '=',
              answerCoding: { code: 'private' },
            },
          ],
        },
        {
          linkId: 'private-insurance-policy',
          text: 'Policy Number',
          type: 'string',
          enableWhen: [
            {
              question: 'insurance-type',
              operator: '=',
              answerCoding: { code: 'private' },
            },
          ],
        },
      ],
    },
    {
      linkId: 'allergies',
      text: 'Known Allergies',
      type: 'group',
      repeats: true,
      item: [
        {
          linkId: 'allergy-substance',
          text: 'Allergen (Drug/Food/Other)',
          type: 'string',
        },
        {
          linkId: 'allergy-reaction',
          text: 'Reaction',
          type: 'string',
        },
        {
          linkId: 'allergy-severity',
          text: 'Severity',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'mild', display: 'Mild' } },
            { valueCoding: { code: 'moderate', display: 'Moderate' } },
            { valueCoding: { code: 'severe', display: 'Severe' } },
          ],
        },
      ],
    },
    {
      linkId: 'medications',
      text: 'Current Medications',
      type: 'group',
      repeats: true,
      item: [
        {
          linkId: 'medication-name',
          text: 'Medication Name',
          type: 'string',
        },
        {
          linkId: 'medication-dose',
          text: 'Dosage',
          type: 'string',
        },
        {
          linkId: 'medication-frequency',
          text: 'Frequency',
          type: 'string',
        },
      ],
    },
    {
      linkId: 'medical-history',
      text: 'Medical History',
      type: 'group',
      item: [
        {
          linkId: 'chronic-conditions',
          text: 'Do you have any of the following conditions?',
          type: 'choice',
          repeats: true,
          answerOption: [
            { valueCoding: { code: 'hypertension', display: 'Hypertension (High Blood Pressure)' } },
            { valueCoding: { code: 'diabetes', display: 'Diabetes' } },
            { valueCoding: { code: 'asthma', display: 'Asthma' } },
            { valueCoding: { code: 'heart-disease', display: 'Heart Disease' } },
            { valueCoding: { code: 'sickle-cell', display: 'Sickle Cell Disease' } },
            { valueCoding: { code: 'hiv', display: 'HIV/AIDS' } },
            { valueCoding: { code: 'hepatitis', display: 'Hepatitis' } },
            { valueCoding: { code: 'tuberculosis', display: 'Tuberculosis (TB)' } },
            { valueCoding: { code: 'epilepsy', display: 'Epilepsy' } },
            { valueCoding: { code: 'kidney-disease', display: 'Kidney Disease' } },
            { valueCoding: { code: 'cancer', display: 'Cancer' } },
            { valueCoding: { code: 'none', display: 'None of the above' } },
          ],
        },
        {
          linkId: 'other-conditions',
          text: 'Other Medical Conditions',
          type: 'text',
        },
        {
          linkId: 'previous-surgeries',
          text: 'Previous Surgeries',
          type: 'text',
        },
        {
          linkId: 'blood-group',
          text: 'Blood Group (if known)',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'A+', display: 'A+' } },
            { valueCoding: { code: 'A-', display: 'A-' } },
            { valueCoding: { code: 'B+', display: 'B+' } },
            { valueCoding: { code: 'B-', display: 'B-' } },
            { valueCoding: { code: 'AB+', display: 'AB+' } },
            { valueCoding: { code: 'AB-', display: 'AB-' } },
            { valueCoding: { code: 'O+', display: 'O+' } },
            { valueCoding: { code: 'O-', display: 'O-' } },
            { valueCoding: { code: 'unknown', display: 'Unknown' } },
          ],
        },
        {
          linkId: 'genotype',
          text: 'Genotype (if known)',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'AA', display: 'AA' } },
            { valueCoding: { code: 'AS', display: 'AS' } },
            { valueCoding: { code: 'SS', display: 'SS' } },
            { valueCoding: { code: 'AC', display: 'AC' } },
            { valueCoding: { code: 'SC', display: 'SC' } },
            { valueCoding: { code: 'unknown', display: 'Unknown' } },
          ],
        },
      ],
    },
    {
      linkId: 'family-history',
      text: 'Family Medical History',
      type: 'group',
      item: [
        {
          linkId: 'family-conditions',
          text: 'Does anyone in your immediate family have:',
          type: 'choice',
          repeats: true,
          answerOption: [
            { valueCoding: { code: 'hypertension', display: 'Hypertension' } },
            { valueCoding: { code: 'diabetes', display: 'Diabetes' } },
            { valueCoding: { code: 'heart-disease', display: 'Heart Disease' } },
            { valueCoding: { code: 'sickle-cell', display: 'Sickle Cell' } },
            { valueCoding: { code: 'cancer', display: 'Cancer' } },
            { valueCoding: { code: 'mental-illness', display: 'Mental Illness' } },
            { valueCoding: { code: 'none', display: 'None of the above' } },
          ],
        },
      ],
    },
    {
      linkId: 'lifestyle',
      text: 'Lifestyle Information',
      type: 'group',
      item: [
        {
          linkId: 'smoking-status',
          text: 'Do you smoke?',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'never', display: 'Never smoked' } },
            { valueCoding: { code: 'former', display: 'Former smoker' } },
            { valueCoding: { code: 'current', display: 'Current smoker' } },
          ],
        },
        {
          linkId: 'alcohol-use',
          text: 'Do you drink alcohol?',
          type: 'choice',
          answerOption: [
            { valueCoding: { code: 'never', display: 'Never' } },
            { valueCoding: { code: 'occasionally', display: 'Occasionally' } },
            { valueCoding: { code: 'regularly', display: 'Regularly' } },
          ],
        },
      ],
    },
    {
      linkId: 'consent',
      text: 'Consent',
      type: 'group',
      item: [
        {
          linkId: 'consent-treatment',
          text: 'I consent to receive medical treatment at this facility and understand that I am responsible for providing accurate health information.',
          type: 'boolean',
          required: true,
        },
        {
          linkId: 'consent-data',
          text: 'I consent to my health information being stored and used for my medical care.',
          type: 'boolean',
          required: true,
        },
      ],
    },
  ],
};
