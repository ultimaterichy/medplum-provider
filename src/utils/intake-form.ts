// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { addProfileToResource, createReference, getQuestionnaireAnswers } from '@medplum/core';
import type { MedplumClient } from '@medplum/core';
import type { Organization, Patient, Questionnaire, QuestionnaireResponse, Reference } from '@medplum/fhirtypes';
import {
  addAllergy,
  addCondition,
  addConsent,
  addCoverage,
  addExtension,
  addFamilyMemberHistory,
  addImmunization,
  addLanguage,
  addMedication,
  addPharmacy,
  consentCategoryMapping,
  consentPolicyRuleMapping,
  consentScopeMapping,
  convertDateToDateTime,
  extensionURLMapping,
  getGroupRepeatedAnswers,
  getHumanName,
  getPatientAddress,
  observationCategoryMapping,
  observationCodeMapping,
  PROFILE_URLS,
  upsertObservation,
} from './intake-utils';

export async function onboardPatient(
  medplum: MedplumClient,
  questionnaire: Questionnaire,
  response: QuestionnaireResponse
): Promise<Patient> {
  const answers = getQuestionnaireAnswers(response);

  // Detect if this is a Nigeria questionnaire
  const isNigeriaQuestionnaire = questionnaire.url?.includes('syntelyx-emr') || questionnaire.name === 'patient-intake-nigeria';

  let patient: Patient = {
    resourceType: 'Patient',
  };

  patient = addProfileToResource(patient, PROFILE_URLS.Patient);

  // Handle demographic information

  const patientName = getHumanName(answers);
  if (patientName) {
    patient.name = [patientName];
  }

  if (answers['dob']?.valueDate) {
    patient.birthDate = answers['dob'].valueDate;
  }

  const patientAddress = getPatientAddress(answers);
  if (patientAddress) {
    patient.address = [patientAddress];
  }

  if (answers['gender-identity']?.valueCoding?.code) {
    patient.gender = answers['gender-identity'].valueCoding.code as Patient['gender'];
  }

  // Handle phone numbers
  patient.telecom = [];
  if (answers['phone']?.valueString) {
    patient.telecom.push({ system: 'phone', value: answers['phone'].valueString, use: 'mobile' });
  }
  if (answers['alt-phone']?.valueString) {
    patient.telecom.push({ system: 'phone', value: answers['alt-phone'].valueString, use: 'home' });
  }
  if (answers['email']?.valueString) {
    patient.telecom.push({ system: 'email', value: answers['email'].valueString });
  }

  // Handle identifiers - US SSN or Nigeria-specific
  if (answers['ssn']?.valueString) {
    patient.identifier = [
      {
        type: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
              code: 'SS',
            },
          ],
        },
        system: 'http://hl7.org/fhir/sid/us-ssn',
        value: answers['ssn'].valueString,
      },
    ];
  }

  // Handle NHIA number for Nigeria
  if (answers['nhia-number']?.valueString) {
    patient.identifier = patient.identifier || [];
    patient.identifier.push({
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
      value: answers['nhia-number'].valueString,
    });
  }

  // Handle marital status (Nigeria questionnaire)
  if (answers['marital-status']?.valueCoding?.code) {
    patient.maritalStatus = {
      coding: [
        {
          system: 'http://terminology.hl7.org/CodeSystem/v3-MaritalStatus',
          code: answers['marital-status'].valueCoding.code,
          display: answers['marital-status'].valueCoding.display,
        },
      ],
    };
  }

  // Handle emergency contacts
  if (isNigeriaQuestionnaire) {
    // Nigeria single emergency contact format
    const emergencyContactName = answers['emergency-contact-name']?.valueString;
    if (emergencyContactName) {
      patient.contact = [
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
              text: answers['emergency-contact-relationship']?.valueCoding?.display || 'Emergency Contact',
            },
          ],
          name: {
            text: emergencyContactName,
          },
          telecom: answers['emergency-contact-phone']?.valueString
            ? [{ system: 'phone', value: answers['emergency-contact-phone'].valueString }]
            : undefined,
          address: answers['emergency-contact-address']?.valueString
            ? { text: answers['emergency-contact-address'].valueString }
            : undefined,
        },
      ];
    }
  } else {
    // US repeating emergency contacts format
    const emergencyContacts = getGroupRepeatedAnswers(questionnaire, response, 'emergency-contact');
    if (emergencyContacts) {
      patient.contact = [];
      for (const contact of emergencyContacts) {
        patient.contact.push({
          relationship: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v2-0131',
                  code: 'EP',
                  display: 'Emergency contact person',
                },
              ],
            },
          ],
          name: getHumanName(contact, 'emergency-contact-'),
          telecom: [{ system: 'phone', value: contact['emergency-contact-phone']?.valueString }],
        });
      }
    }
  }

  // Handle US-specific extensions
  if (!isNigeriaQuestionnaire) {
    addExtension(patient, extensionURLMapping.race, 'valueCoding', answers['race'], 'ombCategory');
    addExtension(patient, extensionURLMapping.ethnicity, 'valueCoding', answers['ethnicity'], 'ombCategory');
    addExtension(patient, extensionURLMapping.veteran, 'valueBoolean', answers['veteran-status']);

    addLanguage(patient, answers['languages-spoken']?.valueCoding);
    addLanguage(patient, answers['preferred-language']?.valueCoding, true);
  }

  // Create the patient resource
  patient = await medplum.createResource(patient);

  // NOTE: Updating the questionnaire response does not trigger a loop because the bot subscription
  // is configured for "create"-only event.
  response.subject = createReference(patient);
  await medplum.createResource(response);

  // Handle Nigeria-specific data
  if (isNigeriaQuestionnaire) {
    // Handle allergies (Nigeria format - simple string-based)
    const allergies = getGroupRepeatedAnswers(questionnaire, response, 'allergies');
    for (const allergy of allergies) {
      if (allergy['allergy-substance']?.valueString) {
        await medplum.createResource({
          resourceType: 'AllergyIntolerance',
          patient: createReference(patient),
          clinicalStatus: {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical',
                code: 'active',
              },
            ],
          },
          code: {
            text: allergy['allergy-substance'].valueString,
          },
          reaction: allergy['allergy-reaction']?.valueString
            ? [
                {
                  manifestation: [{ text: allergy['allergy-reaction'].valueString }],
                  description: allergy['allergy-reaction'].valueString,
                  severity: allergy['allergy-severity']?.valueCoding?.code as 'mild' | 'moderate' | 'severe' | undefined,
                },
              ]
            : undefined,
        });
      }
    }

    // Handle medications (Nigeria format)
    const medications = getGroupRepeatedAnswers(questionnaire, response, 'medications');
    for (const medication of medications) {
      if (medication['medication-name']?.valueString) {
        await medplum.createResource({
          resourceType: 'MedicationStatement',
          status: 'active',
          subject: createReference(patient),
          medicationCodeableConcept: {
            text: medication['medication-name'].valueString,
          },
          dosage: medication['medication-dose']?.valueString || medication['medication-frequency']?.valueString
            ? [
                {
                  text: [medication['medication-dose']?.valueString, medication['medication-frequency']?.valueString]
                    .filter(Boolean)
                    .join(' - '),
                },
              ]
            : undefined,
        });
      }
    }

    // Handle chronic conditions from medical history
    const chronicConditions = answers['chronic-conditions'];
    if (chronicConditions?.valueCoding?.code && chronicConditions.valueCoding.code !== 'none') {
      await medplum.createResource({
        resourceType: 'Condition',
        subject: createReference(patient),
        clinicalStatus: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/condition-clinical',
              code: 'active',
            },
          ],
        },
        code: {
          text: chronicConditions.valueCoding.display,
        },
      });
    }

    // Handle blood group as observation
    if (answers['blood-group']?.valueCoding?.code && answers['blood-group'].valueCoding.code !== 'unknown') {
      await medplum.createResource({
        resourceType: 'Observation',
        status: 'final',
        subject: createReference(patient),
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '882-1',
              display: 'ABO and Rh group [Type] in Blood',
            },
          ],
          text: 'Blood Group',
        },
        valueCodeableConcept: {
          text: answers['blood-group'].valueCoding.display || answers['blood-group'].valueCoding.code,
        },
      });
    }

    // Handle genotype as observation
    if (answers['genotype']?.valueCoding?.code && answers['genotype'].valueCoding.code !== 'unknown') {
      await medplum.createResource({
        resourceType: 'Observation',
        status: 'final',
        subject: createReference(patient),
        code: {
          coding: [
            {
              system: 'https://syntelyx-emr.com/CodeSystem/observation-codes',
              code: 'genotype',
              display: 'Hemoglobin Genotype',
            },
          ],
          text: 'Genotype',
        },
        valueCodeableConcept: {
          text: answers['genotype'].valueCoding.display || answers['genotype'].valueCoding.code,
        },
      });
    }

    // Handle smoking status
    if (answers['smoking-status']?.valueCoding?.code) {
      await medplum.createResource({
        resourceType: 'Observation',
        status: 'final',
        subject: createReference(patient),
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                code: 'social-history',
              },
            ],
          },
        ],
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '72166-2',
              display: 'Tobacco smoking status',
            },
          ],
        },
        valueCodeableConcept: {
          text: answers['smoking-status'].valueCoding.display,
        },
      });
    }

    // Handle consent
    if (answers['consent-treatment']?.valueBoolean) {
      await medplum.createResource({
        resourceType: 'Consent',
        status: 'active',
        patient: createReference(patient),
        scope: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/consentscope',
              code: 'treatment',
            },
          ],
        },
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/consentcategorycodes',
                code: 'medical',
              },
            ],
          },
        ],
        dateTime: new Date().toISOString(),
      });
    }

    // Handle HMO/Insurance coverage
    const insuranceType = answers['insurance-type']?.valueCoding?.code;
    if (insuranceType && insuranceType !== 'none') {
      const coverage: any = {
        resourceType: 'Coverage',
        status: 'active',
        beneficiary: createReference(patient),
        relationship: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/subscriber-relationship',
              code: 'self',
            },
          ],
        },
      };

      if (insuranceType === 'nhia') {
        coverage.type = {
          coding: [{ system: 'https://syntelyx-emr.com/CodeSystem/coverage-type', code: 'nhia', display: 'NHIA' }],
        };
        if (answers['nhia-number']?.valueString) {
          coverage.subscriberId = answers['nhia-number'].valueString;
        }
      } else if (insuranceType === 'hmo') {
        coverage.type = {
          coding: [{ system: 'https://syntelyx-emr.com/CodeSystem/coverage-type', code: 'hmo', display: 'HMO' }],
        };
        if (answers['hmo-provider']?.valueString) {
          coverage.payor = [{ display: answers['hmo-provider'].valueString }];
        }
        if (answers['hmo-id']?.valueString) {
          coverage.subscriberId = answers['hmo-id'].valueString;
        }
      } else if (insuranceType === 'private') {
        coverage.type = {
          coding: [
            { system: 'https://syntelyx-emr.com/CodeSystem/coverage-type', code: 'private', display: 'Private Insurance' },
          ],
        };
        if (answers['private-insurance-provider']?.valueString) {
          coverage.payor = [{ display: answers['private-insurance-provider'].valueString }];
        }
        if (answers['private-insurance-policy']?.valueString) {
          coverage.subscriberId = answers['private-insurance-policy'].valueString;
        }
      }

      await medplum.createResource(coverage);
    }
  } else {
    // Handle US questionnaire data (existing logic)

    // Handle observations
    await upsertObservation(
      medplum,
      patient,
      observationCodeMapping.sexualOrientation,
      observationCategoryMapping.socialHistory,
      'valueCodeableConcept',
      answers['sexual-orientation']?.valueCoding,
      PROFILE_URLS.ObservationSexualOrientation
    );

    await upsertObservation(
      medplum,
      patient,
      observationCodeMapping.housingStatus,
      observationCategoryMapping.sdoh,
      'valueCodeableConcept',
      answers['housing-status']?.valueCoding
    );

    await upsertObservation(
      medplum,
      patient,
      observationCodeMapping.educationLevel,
      observationCategoryMapping.sdoh,
      'valueCodeableConcept',
      answers['education-level']?.valueCoding
    );

    await upsertObservation(
      medplum,
      patient,
      observationCodeMapping.smokingStatus,
      observationCategoryMapping.socialHistory,
      'valueCodeableConcept',
      answers['smoking-status']?.valueCoding,
      PROFILE_URLS.ObservationSmokingStatus
    );

    await upsertObservation(
      medplum,
      patient,
      observationCodeMapping.pregnancyStatus,
      observationCategoryMapping.socialHistory,
      'valueCodeableConcept',
      answers['pregnancy-status']?.valueCoding
    );

    const estimatedDeliveryDate = convertDateToDateTime(answers['estimated-delivery-date']?.valueDate);
    await upsertObservation(
      medplum,
      patient,
      observationCodeMapping.estimatedDeliveryDate,
      observationCategoryMapping.socialHistory,
      'valueDateTime',
      estimatedDeliveryDate ? { valueDateTime: estimatedDeliveryDate } : undefined
    );

    // Handle allergies
    const allergies = getGroupRepeatedAnswers(questionnaire, response, 'allergies');
    for (const allergy of allergies) {
      await addAllergy(medplum, patient, allergy);
    }

    // Handle medications
    const medications = getGroupRepeatedAnswers(questionnaire, response, 'medications');
    for (const medication of medications) {
      await addMedication(medplum, patient, medication);
    }

    // Handle medical history
    const medicalHistory = getGroupRepeatedAnswers(questionnaire, response, 'medical-history');
    for (const history of medicalHistory) {
      await addCondition(medplum, patient, history);
    }

    const familyMemberHistory = getGroupRepeatedAnswers(questionnaire, response, 'family-member-history');
    for (const history of familyMemberHistory) {
      await addFamilyMemberHistory(medplum, patient, history);
    }

    // Handle vaccination history (immunizations)
    const vaccinationHistory = getGroupRepeatedAnswers(questionnaire, response, 'vaccination-history');
    for (const vaccine of vaccinationHistory) {
      await addImmunization(medplum, patient, vaccine);
    }

    // Handle coverage
    const insuranceProviders = getGroupRepeatedAnswers(questionnaire, response, 'coverage-information');
    for (const provider of insuranceProviders) {
      await addCoverage(medplum, patient, provider);
    }

    // Handle preferred pharmacy
    const preferredPharmacyReference = answers['preferred-pharmacy-reference']?.valueReference;
    if (preferredPharmacyReference) {
      await addPharmacy(medplum, patient, preferredPharmacyReference as Reference<Organization>);
    }

    // Handle consents
    await addConsent(
      medplum,
      patient,
      !!answers['consent-for-treatment-signature']?.valueBoolean,
      consentScopeMapping.treatment,
      consentCategoryMapping.med,
      consentPolicyRuleMapping.cric,
      convertDateToDateTime(answers['consent-for-treatment-date']?.valueDate)
    );

    await addConsent(
      medplum,
      patient,
      !!answers['agreement-to-pay-for-treatment-help']?.valueBoolean,
      consentScopeMapping.treatment,
      consentCategoryMapping.pay,
      consentPolicyRuleMapping.hipaaSelfPay,
      convertDateToDateTime(answers['agreement-to-pay-for-treatment-date']?.valueDate)
    );

    await addConsent(
      medplum,
      patient,
      !!answers['notice-of-privacy-practices-signature']?.valueBoolean,
      consentScopeMapping.patientPrivacy,
      consentCategoryMapping.nopp,
      consentPolicyRuleMapping.hipaaNpp,
      convertDateToDateTime(answers['notice-of-privacy-practices-date']?.valueDate)
    );

    await addConsent(
      medplum,
      patient,
      !!answers['acknowledgement-for-advance-directives-signature']?.valueBoolean,
      consentScopeMapping.adr,
      consentCategoryMapping.acd,
      consentPolicyRuleMapping.adr,
      convertDateToDateTime(answers['acknowledgement-for-advance-directives-date']?.valueDate)
    );
  }

  return patient;
}
