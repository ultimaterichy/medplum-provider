// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { Encounter, Location, Patient, Practitioner, Reference } from '@medplum/fhirtypes';
import type { TriageLevel } from '../config/triage';

// Re-export from dedicated config files
export * from '../config/roles';
export * from '../config/triage';

// ============================================
// FHIR Extension URLs
// ============================================
export const FHIR_EXTENSION_BASE = 'https://syntelyx-emr.com/fhir/StructureDefinition';

export const FHIR_EXTENSIONS = {
  // Queue Management
  QUEUE_NUMBER: `${FHIR_EXTENSION_BASE}/queue-number`,
  CHECK_IN_TIME: `${FHIR_EXTENSION_BASE}/check-in-time`,
  PRIORITY: `${FHIR_EXTENSION_BASE}/priority`,

  // Triage
  TRIAGE_LEVEL: `${FHIR_EXTENSION_BASE}/triage-level`,
  TRIAGE_TARGET_MINUTES: `${FHIR_EXTENSION_BASE}/triage-target-minutes`,
  TRIAGE_NOTES: `${FHIR_EXTENSION_BASE}/triage-notes`,
  TRIAGE_FLAG_NOTE: `${FHIR_EXTENSION_BASE}/triage-flag-note`,

  // Emergency/Clinical
  ARRIVAL_MODE: `${FHIR_EXTENSION_BASE}/arrival-mode`,
  SYMPTOM_DURATION: `${FHIR_EXTENSION_BASE}/symptom-duration`,
  PAIN_SCORE: `${FHIR_EXTENSION_BASE}/pain-score`,
  LEVEL_OF_CONSCIOUSNESS: `${FHIR_EXTENSION_BASE}/level-of-consciousness`,

  // Medications
  MEDICATION_UNIT_PRICE: `${FHIR_EXTENSION_BASE}/unit-price`,
  MEDICATION_BRAND_NAMES: `${FHIR_EXTENSION_BASE}/brand-names`,
  MEDICATION_GENERIC_NAME: `${FHIR_EXTENSION_BASE}/generic-name`,
  MEDICATION_CATEGORY: `${FHIR_EXTENSION_BASE}/drug-category`,
  MEDICATION_DESCRIPTION: `${FHIR_EXTENSION_BASE}/description`,

  // Inventory
  STOCK_QUANTITY: `${FHIR_EXTENSION_BASE}/stock-quantity`,
  REORDER_LEVEL: `${FHIR_EXTENSION_BASE}/reorder-level`,
  BATCH_NUMBER: `${FHIR_EXTENSION_BASE}/batch-number`,
  EXPIRY_DATE: `${FHIR_EXTENSION_BASE}/expiry-date`,
  LOT_NUMBER: `${FHIR_EXTENSION_BASE}/lot-number`,

  // Dispensing
  PAYMENT_METHOD: `${FHIR_EXTENSION_BASE}/payment-method`,
  AMOUNT_PAID: `${FHIR_EXTENSION_BASE}/amount-paid`,
  COUNSELING_PROVIDED: `${FHIR_EXTENSION_BASE}/counseling-provided`,

  // Services
  SERVICE_PRICE: `${FHIR_EXTENSION_BASE}/service-price`,
  SAMPLE_TYPE: `${FHIR_EXTENSION_BASE}/sample-type`,
  TURNAROUND_TIME: `${FHIR_EXTENSION_BASE}/turnaround-time`,

  // Inpatient / Bed Management
  BED_STATUS: `${FHIR_EXTENSION_BASE}/bed-status`,
  BED_NUMBER: `${FHIR_EXTENSION_BASE}/bed-number`,
  WARD_NAME: `${FHIR_EXTENSION_BASE}/ward-name`,
  ADMISSION_TYPE: `${FHIR_EXTENSION_BASE}/admission-type`,
  EXPECTED_DISCHARGE: `${FHIR_EXTENSION_BASE}/expected-discharge`,
  SPECIAL_REQUIREMENTS: `${FHIR_EXTENSION_BASE}/special-requirements`,
  DISCHARGE_DESTINATION: `${FHIR_EXTENSION_BASE}/discharge-destination`,
} as const;

// ============================================
// Nigerian States
// ============================================
export type NigeriaState =
  | 'Abia'
  | 'Adamawa'
  | 'Akwa Ibom'
  | 'Anambra'
  | 'Bauchi'
  | 'Bayelsa'
  | 'Benue'
  | 'Borno'
  | 'Cross River'
  | 'Delta'
  | 'Ebonyi'
  | 'Edo'
  | 'Ekiti'
  | 'Enugu'
  | 'FCT'
  | 'Gombe'
  | 'Imo'
  | 'Jigawa'
  | 'Kaduna'
  | 'Kano'
  | 'Katsina'
  | 'Kebbi'
  | 'Kogi'
  | 'Kwara'
  | 'Lagos'
  | 'Nasarawa'
  | 'Niger'
  | 'Ogun'
  | 'Ondo'
  | 'Osun'
  | 'Oyo'
  | 'Plateau'
  | 'Rivers'
  | 'Sokoto'
  | 'Taraba'
  | 'Yobe'
  | 'Zamfara';

// ============================================
// Queue Management
// ============================================
export type QueueStatus = 'waiting' | 'in-progress' | 'completed' | 'no-show';

export interface QueueItem {
  readonly id: string;
  readonly patient: Reference<Patient>;
  readonly encounter?: Reference<Encounter>;
  readonly department: string;
  readonly queueNumber: number;
  readonly status: QueueStatus;
  readonly priority: TriageLevel;
  readonly checkInTime: string;
  readonly calledTime?: string;
  readonly completedTime?: string;
  readonly estimatedWaitMinutes?: number;
  readonly assignedPractitioner?: Reference<Practitioner>;
  readonly notes?: string;
}

// ============================================
// Triage (South African Triage Scale)
// ============================================
// Note: Triage types and constants are now in src/config/triage.ts
// Re-exported above for backward compatibility

// ============================================
// Inpatient / Bed Management
// ============================================
export type BedStatus = 'available' | 'occupied' | 'reserved' | 'cleaning' | 'maintenance';

export interface BedInfo {
  readonly id: string;
  readonly location: Reference<Location>;
  readonly bedNumber: string;
  readonly ward: string;
  readonly status: BedStatus;
  readonly currentPatient?: Reference<Patient>;
  readonly currentEncounter?: Reference<Encounter>;
  readonly lastStatusChange: string;
}

// ============================================
// Payment
// ============================================
export type PaymentMethod = 'cash' | 'pos' | 'bank-transfer' | 'paystack' | 'insurance';

export type PaymentStatus = 'pending' | 'partial' | 'paid' | 'refunded' | 'insurance-pending';

export interface PaymentInfo {
  readonly method: PaymentMethod;
  readonly amount: number;
  readonly currency: 'NGN';
  readonly reference?: string;
  readonly status: PaymentStatus;
  readonly paidAt?: string;
}

// ============================================
// Insurance
// ============================================
export type InsuranceType = 'nhia' | 'hmo' | 'private' | 'none';

export interface InsuranceInfo {
  readonly type: InsuranceType;
  readonly provider?: string;
  readonly policyNumber?: string;
  readonly nhiaNumber?: string;
  readonly expiryDate?: string;
  readonly coveragePercentage?: number;
}

// ============================================
// Department Types
// ============================================
export type DepartmentType =
  | 'opd' // Outpatient Department
  | 'emergency' // Emergency Department
  | 'inpatient' // Inpatient Services
  | 'laboratory' // Laboratory
  | 'pharmacy' // Pharmacy
  | 'radiology' // Radiology/Imaging
  | 'admin'; // Administration

// ============================================
// Staff Roles
// ============================================
// Note: Role types and constants are now in src/config/roles.ts
// Re-exported above for backward compatibility

// ============================================
// Nigerian Address
// ============================================
export interface NigeriaAddress {
  readonly street?: string;
  readonly city?: string;
  readonly lga?: string;
  readonly state: NigeriaState;
  readonly country: 'Nigeria';
}

// ============================================
// Patient Extensions for Nigerian Context
// ============================================
export interface NigeriaPatientInfo {
  readonly mrn: string;
  readonly nhiaNumber?: string;
  readonly address?: NigeriaAddress;
  readonly emergencyContact?: {
    readonly name: string;
    readonly phone: string;
    readonly relationship: string;
  };
  readonly insurance?: InsuranceInfo;
}

/**
 * Alias for NigeriaPatientInfo for backward compatibility
 * @see NigeriaPatientInfo
 */
export type NigeriaPatient = NigeriaPatientInfo;

// ============================================
// Vital Signs
// ============================================
export interface VitalSigns {
  readonly bloodPressureSystolic?: number;
  readonly bloodPressureDiastolic?: number;
  readonly temperature?: number;
  readonly temperatureUnit?: 'C' | 'F';
  readonly pulseRate?: number;
  readonly respiratoryRate?: number;
  readonly oxygenSaturation?: number;
  readonly weight?: number;
  readonly weightUnit?: 'kg' | 'lb';
  readonly height?: number;
  readonly heightUnit?: 'cm' | 'ft';
  readonly painScale?: number; // 0-10
  readonly bloodGlucose?: number;
  readonly bmi?: number;
}

// ============================================
// Lab Order Priority
// ============================================
export type LabPriority = 'routine' | 'urgent' | 'stat';

// ============================================
// Service Catalog Item
// ============================================
export interface ServiceCatalogItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly category: 'consultation' | 'laboratory' | 'imaging' | 'procedure' | 'pharmacy';
  readonly price: number;
  readonly currency: 'NGN';
  readonly description?: string;
  readonly isActive: boolean;
}

// ============================================
// Appointment Status
// ============================================
export type AppointmentStatus =
  | 'proposed'
  | 'pending'
  | 'booked'
  | 'arrived'
  | 'fulfilled'
  | 'cancelled'
  | 'noshow';
