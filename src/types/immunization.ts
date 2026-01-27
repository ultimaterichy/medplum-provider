// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { CodeableConcept, Immunization, Patient } from '@medplum/fhirtypes';

export const CVX_SYSTEM = 'http://hl7.org/fhir/sid/cvx';
export const CPT_SYSTEM = 'http://www.ama-assn.org/go/cpt';
export const MVX_SYSTEM = 'http://hl7.org/fhir/sid/mvx';

export interface VaccineDefinition {
  readonly cvxCode: string;
  readonly name: string;
  readonly shortName: string;
  readonly route: 'IM' | 'SC' | 'ID' | 'PO';
  readonly scheduleAges: string[];
  readonly doseSeries: number;
}

export const NIGERIA_NPI_VACCINES: VaccineDefinition[] = [
  { cvxCode: '19', name: 'BCG', shortName: 'BCG', route: 'ID', scheduleAges: ['birth'], doseSeries: 1 },
  { cvxCode: '08', name: 'Hepatitis B', shortName: 'HepB', route: 'IM', scheduleAges: ['birth'], doseSeries: 1 },
  { cvxCode: '02', name: 'Oral Polio Vaccine', shortName: 'OPV', route: 'PO', scheduleAges: ['birth', '6w', '10w', '14w'], doseSeries: 4 },
  { cvxCode: '10', name: 'Inactivated Polio Vaccine', shortName: 'IPV', route: 'IM', scheduleAges: ['14w'], doseSeries: 1 },
  { cvxCode: '106', name: 'Pentavalent (DPT-HepB-Hib)', shortName: 'Penta', route: 'IM', scheduleAges: ['6w', '10w', '14w'], doseSeries: 3 },
  { cvxCode: '133', name: 'Pneumococcal Conjugate', shortName: 'PCV', route: 'IM', scheduleAges: ['6w', '10w', '14w'], doseSeries: 3 },
  { cvxCode: '119', name: 'Rotavirus', shortName: 'Rota', route: 'PO', scheduleAges: ['6w', '10w', '14w'], doseSeries: 3 },
  { cvxCode: '05', name: 'Measles', shortName: 'Measles', route: 'SC', scheduleAges: ['9m', '15m'], doseSeries: 2 },
  { cvxCode: '37', name: 'Yellow Fever', shortName: 'YF', route: 'SC', scheduleAges: ['9m'], doseSeries: 1 },
  { cvxCode: '114', name: 'Meningococcal A Conjugate', shortName: 'MenA', route: 'IM', scheduleAges: ['12m'], doseSeries: 1 },
];

export const OPTIONAL_VACCINES: VaccineDefinition[] = [
  { cvxCode: '137', name: 'Human Papillomavirus', shortName: 'HPV', route: 'IM', scheduleAges: ['9y', '9y+6m'], doseSeries: 2 },
  { cvxCode: '208', name: 'COVID-19 (Pfizer)', shortName: 'COVID', route: 'IM', scheduleAges: ['12y+'], doseSeries: 2 },
  { cvxCode: '210', name: 'COVID-19 (AstraZeneca)', shortName: 'COVID', route: 'IM', scheduleAges: ['18y+'], doseSeries: 2 },
  { cvxCode: '25', name: 'Typhoid', shortName: 'Typhoid', route: 'IM', scheduleAges: ['2y+'], doseSeries: 1 },
];

export interface ImmunizationStatus {
  vaccine: VaccineDefinition;
  status: 'completed' | 'due' | 'overdue' | 'not-due';
  doseNumber: number;
  lastDoseDate?: string;
  nextDueDate?: string;
  immunization?: Immunization;
}

export interface ImmunizationScheduleEntry {
  ageLabel: string;
  ageInDays: number;
  vaccines: VaccineDefinition[];
}

export const NIGERIA_IMMUNIZATION_SCHEDULE: ImmunizationScheduleEntry[] = [
  { ageLabel: 'At Birth', ageInDays: 0, vaccines: NIGERIA_NPI_VACCINES.filter(v => v.scheduleAges.includes('birth')) },
  { ageLabel: '6 Weeks', ageInDays: 42, vaccines: NIGERIA_NPI_VACCINES.filter(v => v.scheduleAges.includes('6w')) },
  { ageLabel: '10 Weeks', ageInDays: 70, vaccines: NIGERIA_NPI_VACCINES.filter(v => v.scheduleAges.includes('10w')) },
  { ageLabel: '14 Weeks', ageInDays: 98, vaccines: NIGERIA_NPI_VACCINES.filter(v => v.scheduleAges.includes('14w')) },
  { ageLabel: '9 Months', ageInDays: 274, vaccines: NIGERIA_NPI_VACCINES.filter(v => v.scheduleAges.includes('9m')) },
  { ageLabel: '12 Months', ageInDays: 365, vaccines: NIGERIA_NPI_VACCINES.filter(v => v.scheduleAges.includes('12m')) },
  { ageLabel: '15 Months', ageInDays: 456, vaccines: NIGERIA_NPI_VACCINES.filter(v => v.scheduleAges.includes('15m')) },
];

export const BODY_SITES = [
  { code: 'LA', display: 'Left Arm' },
  { code: 'RA', display: 'Right Arm' },
  { code: 'LT', display: 'Left Thigh' },
  { code: 'RT', display: 'Right Thigh' },
  { code: 'LLFA', display: 'Left Lower Forearm' },
];

export const ADMINISTRATION_ROUTES = [
  { code: 'IM', display: 'Intramuscular' },
  { code: 'SC', display: 'Subcutaneous' },
  { code: 'ID', display: 'Intradermal' },
  { code: 'PO', display: 'Oral' },
];

export function calculatePatientAgeInDays(patient: Patient): number {
  if (!patient.birthDate) return 0;
  const birthDate = new Date(patient.birthDate);
  const today = new Date();
  const diffTime = today.getTime() - birthDate.getTime();
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
}

export function getVaccineStatus(
  vaccine: VaccineDefinition,
  immunizations: Immunization[],
  patientAgeInDays: number
): ImmunizationStatus {
  const vaccineImmunizations = immunizations.filter(
    (imm) => imm.vaccineCode?.coding?.some((c) => c.code === vaccine.cvxCode)
  );

  const completedDoses = vaccineImmunizations.filter((imm) => imm.status === 'completed').length;
  const lastDose = vaccineImmunizations
    .filter((imm) => imm.status === 'completed')
    .sort((a, b) => {
      const dateA = a.occurrenceDateTime || '';
      const dateB = b.occurrenceDateTime || '';
      return dateB.localeCompare(dateA);
    })[0];

  if (completedDoses >= vaccine.doseSeries) {
    return {
      vaccine,
      status: 'completed',
      doseNumber: completedDoses,
      lastDoseDate: lastDose?.occurrenceDateTime,
      immunization: lastDose,
    };
  }

  const scheduleEntry = NIGERIA_IMMUNIZATION_SCHEDULE.find((entry) =>
    entry.vaccines.some((v) => v.cvxCode === vaccine.cvxCode)
  );

  if (!scheduleEntry) {
    return {
      vaccine,
      status: 'not-due',
      doseNumber: completedDoses,
      lastDoseDate: lastDose?.occurrenceDateTime,
    };
  }

  const dueAgeInDays = scheduleEntry.ageInDays;
  const gracePeriodDays = 14;

  if (patientAgeInDays < dueAgeInDays - gracePeriodDays) {
    return {
      vaccine,
      status: 'not-due',
      doseNumber: completedDoses,
      lastDoseDate: lastDose?.occurrenceDateTime,
    };
  }

  if (patientAgeInDays > dueAgeInDays + 30 && completedDoses < vaccine.doseSeries) {
    return {
      vaccine,
      status: 'overdue',
      doseNumber: completedDoses,
      lastDoseDate: lastDose?.occurrenceDateTime,
    };
  }

  return {
    vaccine,
    status: 'due',
    doseNumber: completedDoses,
    lastDoseDate: lastDose?.occurrenceDateTime,
  };
}
