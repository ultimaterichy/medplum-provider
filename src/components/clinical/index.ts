// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * Clinical Module Components
 *
 * This module provides components for clinical workflows including:
 * - Doctor dashboard and queue management
 * - Patient consultation forms
 * - Vital signs entry
 * - Prescription building
 * - Laboratory orders
 * - Imaging orders
 * - Patient referrals
 */

// Dashboard
export { DoctorDashboard } from './DoctorDashboard';

// Consultation
export { ConsultationForm } from './ConsultationForm';
export type { ConsultationFormProps } from './ConsultationForm';

// Vital Signs
export { VitalsEntry } from './VitalsEntry';
export type { VitalsEntryProps } from './VitalsEntry';

// Prescriptions
export { PrescriptionBuilder } from './PrescriptionBuilder';
export type { PrescriptionBuilderProps } from './PrescriptionBuilder';

// Laboratory
export { LabOrderForm } from './LabOrderForm';
export type { LabOrderFormProps } from './LabOrderForm';

// Imaging
export { ImagingOrderForm } from './ImagingOrderForm';
export type { ImagingOrderFormProps } from './ImagingOrderForm';

// Referrals
export { ReferralForm } from './ReferralForm';
export type { ReferralFormProps } from './ReferralForm';

// Patient Chart (if exists)
export { PatientChart } from './PatientChart';
