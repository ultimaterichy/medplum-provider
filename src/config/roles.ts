// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * Role configuration for SyntelyxEMR
 *
 * This file defines all staff roles, their codes, and groupings.
 * Role codes must match the PractitionerRole resources in medplum/seeds/roles.json
 */

// System URIs
export const ROLE_SYSTEM = 'https://syntelyx-emr.com/role';
export const SNOMED_SYSTEM = 'http://snomed.info/sct';

/**
 * Role codes matching the seed data in medplum/seeds/roles.json
 * These are used as identifiers for PractitionerRole resources
 */
export const ROLE_CODES = {
  // Doctors / Physicians
  DOCTOR_GENERAL: 'role-doctor-general',
  DOCTOR_CARDIOLOGY: 'role-doctor-cardiology',
  DOCTOR_PEDIATRICS: 'role-doctor-pediatrics',
  DOCTOR_SURGERY: 'role-doctor-surgery',
  DOCTOR_OBGYN: 'role-doctor-obgyn',

  // Nursing
  NURSE: 'role-nurse',

  // Laboratory
  LAB_TECHNICIAN: 'role-lab-technician',
  LAB_SCIENTIST: 'role-lab-scientist',

  // Pharmacy
  PHARMACIST: 'role-pharmacist',

  // Radiology / Imaging
  RADIOLOGIST: 'role-radiologist',
  RADIOLOGY_TECH: 'role-radiology-tech',

  // Administrative
  RECEPTIONIST: 'role-receptionist',
  BILLING_OFFICER: 'role-billing-officer',
  ADMINISTRATOR: 'role-administrator',
} as const;

export type RoleCode = (typeof ROLE_CODES)[keyof typeof ROLE_CODES];

/**
 * SNOMED CT codes for healthcare roles
 * Used for interoperability and standard coding
 */
export const SNOMED_ROLE_CODES = {
  PHYSICIAN: '309343006', // Physician
  SURGEON: '304292004', // Surgeon
  NURSE: '106292003', // Professional nurse
  LAB_TECHNICIAN: '159141008', // Laboratory technician
  LAB_SCIENTIST: '61246008', // Laboratory medicine specialist
  PHARMACIST: '46255001', // Pharmacist
  RADIOLOGIST: '66862007', // Radiologist
  RADIOGRAPHER: '159016003', // Radiographer
  RECEPTIONIST: '159561009', // Receptionist
  ADMIN_STAFF: '224608005', // Administrative healthcare staff
} as const;

/**
 * Role groups for permission checking and filtering
 */
export const ROLE_GROUPS = {
  /** All doctors and specialists who can see patients */
  DOCTORS: [
    ROLE_CODES.DOCTOR_GENERAL,
    ROLE_CODES.DOCTOR_CARDIOLOGY,
    ROLE_CODES.DOCTOR_PEDIATRICS,
    ROLE_CODES.DOCTOR_SURGERY,
    ROLE_CODES.DOCTOR_OBGYN,
  ],

  /** Clinical staff who can document in patient charts */
  CLINICAL: [
    ROLE_CODES.DOCTOR_GENERAL,
    ROLE_CODES.DOCTOR_CARDIOLOGY,
    ROLE_CODES.DOCTOR_PEDIATRICS,
    ROLE_CODES.DOCTOR_SURGERY,
    ROLE_CODES.DOCTOR_OBGYN,
    ROLE_CODES.NURSE,
  ],

  /** Staff who can perform triage */
  CAN_TRIAGE: [ROLE_CODES.NURSE, ROLE_CODES.DOCTOR_GENERAL],

  /** Staff who can prescribe medications */
  CAN_PRESCRIBE: [
    ROLE_CODES.DOCTOR_GENERAL,
    ROLE_CODES.DOCTOR_CARDIOLOGY,
    ROLE_CODES.DOCTOR_PEDIATRICS,
    ROLE_CODES.DOCTOR_SURGERY,
    ROLE_CODES.DOCTOR_OBGYN,
  ],

  /** Staff who can order labs */
  CAN_ORDER_LABS: [
    ROLE_CODES.DOCTOR_GENERAL,
    ROLE_CODES.DOCTOR_CARDIOLOGY,
    ROLE_CODES.DOCTOR_PEDIATRICS,
    ROLE_CODES.DOCTOR_SURGERY,
    ROLE_CODES.DOCTOR_OBGYN,
    ROLE_CODES.NURSE,
  ],

  /** Staff who can process lab results */
  LABORATORY: [ROLE_CODES.LAB_TECHNICIAN, ROLE_CODES.LAB_SCIENTIST],

  /** Staff who can dispense medications */
  PHARMACY: [ROLE_CODES.PHARMACIST],

  /** Staff who can interpret imaging */
  RADIOLOGY: [ROLE_CODES.RADIOLOGIST, ROLE_CODES.RADIOLOGY_TECH],

  /** Staff who handle patient check-in and scheduling */
  RECEPTION: [ROLE_CODES.RECEPTIONIST],

  /** Staff who handle billing and payments */
  BILLING: [ROLE_CODES.BILLING_OFFICER],

  /** Administrative staff with broad access */
  ADMINISTRATIVE: [ROLE_CODES.RECEPTIONIST, ROLE_CODES.BILLING_OFFICER, ROLE_CODES.ADMINISTRATOR],

  /** Nursing staff */
  NURSING: [ROLE_CODES.NURSE],
} as const;

export type RoleGroup = keyof typeof ROLE_GROUPS;

/**
 * Role display information for UI
 */
export interface RoleInfo {
  readonly code: RoleCode;
  readonly name: string;
  readonly shortName: string;
  readonly department: string;
  readonly snomedCode: string;
  readonly color: string;
}

export const ROLE_INFO: Record<RoleCode, RoleInfo> = {
  [ROLE_CODES.DOCTOR_GENERAL]: {
    code: ROLE_CODES.DOCTOR_GENERAL,
    name: 'General Practitioner',
    shortName: 'GP',
    department: 'Outpatient',
    snomedCode: SNOMED_ROLE_CODES.PHYSICIAN,
    color: 'blue',
  },
  [ROLE_CODES.DOCTOR_CARDIOLOGY]: {
    code: ROLE_CODES.DOCTOR_CARDIOLOGY,
    name: 'Cardiologist',
    shortName: 'Cardio',
    department: 'Cardiology',
    snomedCode: SNOMED_ROLE_CODES.PHYSICIAN,
    color: 'red',
  },
  [ROLE_CODES.DOCTOR_PEDIATRICS]: {
    code: ROLE_CODES.DOCTOR_PEDIATRICS,
    name: 'Pediatrician',
    shortName: 'Peds',
    department: 'Pediatrics',
    snomedCode: SNOMED_ROLE_CODES.PHYSICIAN,
    color: 'pink',
  },
  [ROLE_CODES.DOCTOR_SURGERY]: {
    code: ROLE_CODES.DOCTOR_SURGERY,
    name: 'Surgeon',
    shortName: 'Surg',
    department: 'Surgery',
    snomedCode: SNOMED_ROLE_CODES.SURGEON,
    color: 'grape',
  },
  [ROLE_CODES.DOCTOR_OBGYN]: {
    code: ROLE_CODES.DOCTOR_OBGYN,
    name: 'OB/GYN Specialist',
    shortName: 'OB/GYN',
    department: 'Obstetrics & Gynecology',
    snomedCode: SNOMED_ROLE_CODES.PHYSICIAN,
    color: 'violet',
  },
  [ROLE_CODES.NURSE]: {
    code: ROLE_CODES.NURSE,
    name: 'Registered Nurse',
    shortName: 'RN',
    department: 'Nursing',
    snomedCode: SNOMED_ROLE_CODES.NURSE,
    color: 'teal',
  },
  [ROLE_CODES.LAB_TECHNICIAN]: {
    code: ROLE_CODES.LAB_TECHNICIAN,
    name: 'Laboratory Technician',
    shortName: 'Lab Tech',
    department: 'Laboratory',
    snomedCode: SNOMED_ROLE_CODES.LAB_TECHNICIAN,
    color: 'cyan',
  },
  [ROLE_CODES.LAB_SCIENTIST]: {
    code: ROLE_CODES.LAB_SCIENTIST,
    name: 'Laboratory Scientist',
    shortName: 'Lab Sci',
    department: 'Laboratory',
    snomedCode: SNOMED_ROLE_CODES.LAB_SCIENTIST,
    color: 'cyan',
  },
  [ROLE_CODES.PHARMACIST]: {
    code: ROLE_CODES.PHARMACIST,
    name: 'Pharmacist',
    shortName: 'Pharm',
    department: 'Pharmacy',
    snomedCode: SNOMED_ROLE_CODES.PHARMACIST,
    color: 'green',
  },
  [ROLE_CODES.RADIOLOGIST]: {
    code: ROLE_CODES.RADIOLOGIST,
    name: 'Radiologist',
    shortName: 'Rad',
    department: 'Radiology',
    snomedCode: SNOMED_ROLE_CODES.RADIOLOGIST,
    color: 'indigo',
  },
  [ROLE_CODES.RADIOLOGY_TECH]: {
    code: ROLE_CODES.RADIOLOGY_TECH,
    name: 'Radiology Technician',
    shortName: 'Rad Tech',
    department: 'Radiology',
    snomedCode: SNOMED_ROLE_CODES.RADIOGRAPHER,
    color: 'indigo',
  },
  [ROLE_CODES.RECEPTIONIST]: {
    code: ROLE_CODES.RECEPTIONIST,
    name: 'Receptionist',
    shortName: 'Recept',
    department: 'Front Desk',
    snomedCode: SNOMED_ROLE_CODES.RECEPTIONIST,
    color: 'orange',
  },
  [ROLE_CODES.BILLING_OFFICER]: {
    code: ROLE_CODES.BILLING_OFFICER,
    name: 'Billing Officer',
    shortName: 'Billing',
    department: 'Finance',
    snomedCode: SNOMED_ROLE_CODES.ADMIN_STAFF,
    color: 'yellow',
  },
  [ROLE_CODES.ADMINISTRATOR]: {
    code: ROLE_CODES.ADMINISTRATOR,
    name: 'Hospital Administrator',
    shortName: 'Admin',
    department: 'Administration',
    snomedCode: SNOMED_ROLE_CODES.ADMIN_STAFF,
    color: 'gray',
  },
};

/**
 * Helper function to check if a role is in a specific group
 */
export function isRoleInGroup(roleCode: string, group: RoleGroup): boolean {
  return (ROLE_GROUPS[group] as readonly string[]).includes(roleCode);
}

/**
 * Helper function to get role info by code
 */
export function getRoleInfo(roleCode: string): RoleInfo | undefined {
  return ROLE_INFO[roleCode as RoleCode];
}

/**
 * Helper function to get all roles in a group
 */
export function getRolesInGroup(group: RoleGroup): readonly RoleCode[] {
  return ROLE_GROUPS[group];
}

/**
 * Get roles as options for select/dropdown components
 */
export function getRoleOptions(): Array<{ value: string; label: string }> {
  return Object.values(ROLE_INFO).map((info) => ({
    value: info.code,
    label: info.name,
  }));
}

/**
 * Get roles in a group as options for select/dropdown components
 */
export function getRoleGroupOptions(group: RoleGroup): Array<{ value: string; label: string }> {
  return ROLE_GROUPS[group].map((code) => ({
    value: code,
    label: ROLE_INFO[code].name,
  }));
}
