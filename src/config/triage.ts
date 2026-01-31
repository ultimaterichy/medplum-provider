// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * Triage configuration for SyntelyxEMR
 *
 * Implements the South African Triage Scale (SATS) which is commonly used
 * in African healthcare settings. This scale categorizes patients based on
 * urgency of care needed.
 *
 * Triage is typically performed by:
 * - Triage nurses at reception/emergency
 * - General practitioners in urgent cases
 *
 * Triage points in patient flow:
 * 1. At check-in (for walk-in patients)
 * 2. In Emergency department (for urgent cases)
 * 3. During nursing assessment (before doctor consultation)
 */

/**
 * Triage levels based on South African Triage Scale
 */
export type TriageLevel = 'red' | 'orange' | 'yellow' | 'green' | 'blue';

/**
 * Detailed information for each triage level
 */
export interface TriageLevelInfo {
  readonly level: TriageLevel;
  readonly name: string;
  readonly description: string;
  readonly targetMinutes: number;
  readonly color: string;
  readonly backgroundColor: string;
  readonly textColor: string;
  readonly examples: readonly string[];
}

/**
 * Triage levels configuration
 * Based on South African Triage Scale (SATS)
 */
export const TRIAGE_LEVELS: Record<TriageLevel, TriageLevelInfo> = {
  red: {
    level: 'red',
    name: 'Resuscitation',
    description: 'Immediate life-threatening condition requiring immediate intervention',
    targetMinutes: 0,
    color: '#e53935',
    backgroundColor: '#ffebee',
    textColor: '#b71c1c',
    examples: [
      'Cardiac arrest',
      'Respiratory arrest',
      'Severe shock',
      'Major trauma with active bleeding',
      'Unconscious patient',
    ],
  },
  orange: {
    level: 'orange',
    name: 'Emergency',
    description: 'Very urgent condition that could become life-threatening',
    targetMinutes: 10,
    color: '#ff9800',
    backgroundColor: '#fff3e0',
    textColor: '#e65100',
    examples: [
      'Chest pain with cardiac history',
      'Severe difficulty breathing',
      'High fever with altered consciousness',
      'Severe allergic reaction',
      'Active seizure',
    ],
  },
  yellow: {
    level: 'yellow',
    name: 'Urgent',
    description: 'Urgent condition requiring prompt attention',
    targetMinutes: 30,
    color: '#fdd835',
    backgroundColor: '#fffde7',
    textColor: '#f57f17',
    examples: [
      'Moderate pain',
      'High fever without danger signs',
      'Vomiting/diarrhea with dehydration signs',
      'Minor head injury (alert)',
      'Abdominal pain',
    ],
  },
  green: {
    level: 'green',
    name: 'Standard',
    description: 'Standard cases that can wait for routine care',
    targetMinutes: 60,
    color: '#43a047',
    backgroundColor: '#e8f5e9',
    textColor: '#1b5e20',
    examples: [
      'Minor injuries',
      'Mild fever',
      'Chronic condition follow-up',
      'Minor infections',
      'Prescription refills',
    ],
  },
  blue: {
    level: 'blue',
    name: 'Non-urgent',
    description: 'Non-urgent cases suitable for scheduled appointments',
    targetMinutes: 120,
    color: '#1e88e5',
    backgroundColor: '#e3f2fd',
    textColor: '#0d47a1',
    examples: [
      'Routine check-ups',
      'Administrative visits',
      'Medical certificates',
      'Chronic disease monitoring',
      'Preventive care',
    ],
  },
} as const;

/**
 * Order of triage levels from most to least urgent
 */
export const TRIAGE_LEVEL_ORDER: readonly TriageLevel[] = ['red', 'orange', 'yellow', 'green', 'blue'];

/**
 * Get numeric priority for sorting (lower = more urgent)
 */
export function getTriagePriority(level: TriageLevel): number {
  return TRIAGE_LEVEL_ORDER.indexOf(level);
}

/**
 * Compare two triage levels for sorting
 * Returns negative if a is more urgent, positive if b is more urgent
 */
export function compareTriageLevels(a: TriageLevel, b: TriageLevel): number {
  return getTriagePriority(a) - getTriagePriority(b);
}

/**
 * Get triage level info by level
 */
export function getTriageLevelInfo(level: TriageLevel): TriageLevelInfo {
  return TRIAGE_LEVELS[level];
}

/**
 * Get triage level options for select/dropdown components
 */
export function getTriageLevelOptions(): Array<{ value: TriageLevel; label: string; color: string }> {
  return TRIAGE_LEVEL_ORDER.map((level) => ({
    value: level,
    label: `${TRIAGE_LEVELS[level].name} (${TRIAGE_LEVELS[level].targetMinutes === 0 ? 'Immediate' : `${TRIAGE_LEVELS[level].targetMinutes} min`})`,
    color: TRIAGE_LEVELS[level].color,
  }));
}

/**
 * Check if a patient has exceeded their target wait time
 */
export function isOverdueForTriage(level: TriageLevel, waitTimeMinutes: number): boolean {
  return waitTimeMinutes > TRIAGE_LEVELS[level].targetMinutes;
}

/**
 * Get the urgency status based on wait time vs target
 */
export function getWaitTimeStatus(
  level: TriageLevel,
  waitTimeMinutes: number
): 'within-target' | 'approaching' | 'overdue' {
  const target = TRIAGE_LEVELS[level].targetMinutes;
  if (target === 0) {
    // Red level should always be immediate
    return waitTimeMinutes > 0 ? 'overdue' : 'within-target';
  }
  if (waitTimeMinutes > target) {
    return 'overdue';
  }
  if (waitTimeMinutes > target * 0.75) {
    return 'approaching';
  }
  return 'within-target';
}

/**
 * Default triage level for new encounters
 */
export const DEFAULT_TRIAGE_LEVEL: TriageLevel = 'green';

/**
 * FHIR extension URLs for triage data
 */
export const TRIAGE_EXTENSIONS = {
  /** The triage level (red/orange/yellow/green/blue) */
  LEVEL: 'https://syntelyx-emr.com/fhir/StructureDefinition/triage-level',
  /** Target wait time in minutes based on triage level */
  TARGET_MINUTES: 'https://syntelyx-emr.com/fhir/StructureDefinition/triage-target-minutes',
  /** Clinical notes from triage assessment */
  NOTES: 'https://syntelyx-emr.com/fhir/StructureDefinition/triage-notes',
  /** Flag note for urgent cases */
  FLAG_NOTE: 'https://syntelyx-emr.com/fhir/StructureDefinition/triage-flag-note',
  /** Timestamp when triage was performed */
  TIMESTAMP: 'https://syntelyx-emr.com/fhir/StructureDefinition/triage-timestamp',
  /** Reference to practitioner who performed triage */
  PERFORMED_BY: 'https://syntelyx-emr.com/fhir/StructureDefinition/triage-performed-by',
} as const;

/**
 * FHIR Flag category for triage flags
 */
export const TRIAGE_FLAG_CATEGORY = {
  system: 'https://syntelyx-emr.com/codes/flag-category',
  code: 'triage',
  display: 'Triage Priority',
} as const;
