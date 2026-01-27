// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  NativeSelect,
  NumberInput,
  Select,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference, formatHumanName, getDisplayString } from '@medplum/core';
import type {
  DiagnosticReport,
  Observation,
  Patient,
  Practitioner,
  ServiceRequest,
  Specimen,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconFlask, IconPlus, IconTrash } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { getReferenceString } from '@medplum/core';

export interface OrderWithDetails {
  order: ServiceRequest;
  patient?: Patient;
  requester?: Practitioner;
  specimen?: Specimen;
  report?: DiagnosticReport;
}

export interface ResultEntryProps {
  /** The lab order to enter results for */
  readonly order: OrderWithDetails;
  /** Callback when results are saved */
  readonly onSuccess?: () => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
}

interface ResultItem {
  id: string;
  parameterName: string;
  value: string;
  unit: string;
  referenceRangeLow?: number;
  referenceRangeHigh?: number;
  interpretation: string;
  comments: string;
}

const INTERPRETATION_OPTIONS = [
  { value: 'N', label: 'Normal' },
  { value: 'L', label: 'Low' },
  { value: 'H', label: 'High' },
  { value: 'LL', label: 'Critically Low' },
  { value: 'HH', label: 'Critically High' },
  { value: 'A', label: 'Abnormal' },
];

interface LabParameter {
  name: string;
  unit: string;
  refLow?: number;
  refHigh?: number;
  category: string;
}

const LAB_PARAMETERS: LabParameter[] = [
  // Hematology
  { name: 'Hemoglobin (Hb)', unit: 'g/dL', refLow: 12, refHigh: 17, category: 'Hematology' },
  { name: 'Hematocrit (HCT)', unit: '%', refLow: 36, refHigh: 50, category: 'Hematology' },
  { name: 'Red Blood Cells (RBC)', unit: 'x10^12/L', refLow: 4.0, refHigh: 6.0, category: 'Hematology' },
  { name: 'White Blood Cells (WBC)', unit: 'x10^9/L', refLow: 4.0, refHigh: 11.0, category: 'Hematology' },
  { name: 'Platelets (PLT)', unit: 'x10^9/L', refLow: 150, refHigh: 400, category: 'Hematology' },
  { name: 'Mean Corpuscular Volume (MCV)', unit: 'fL', refLow: 80, refHigh: 100, category: 'Hematology' },
  { name: 'Mean Corpuscular Hemoglobin (MCH)', unit: 'pg', refLow: 27, refHigh: 33, category: 'Hematology' },
  { name: 'MCHC', unit: 'g/dL', refLow: 32, refHigh: 36, category: 'Hematology' },
  { name: 'Red Cell Distribution Width (RDW)', unit: '%', refLow: 11.5, refHigh: 14.5, category: 'Hematology' },
  { name: 'Neutrophils', unit: '%', refLow: 40, refHigh: 70, category: 'Hematology' },
  { name: 'Lymphocytes', unit: '%', refLow: 20, refHigh: 40, category: 'Hematology' },
  { name: 'Monocytes', unit: '%', refLow: 2, refHigh: 8, category: 'Hematology' },
  { name: 'Eosinophils', unit: '%', refLow: 1, refHigh: 4, category: 'Hematology' },
  { name: 'Basophils', unit: '%', refLow: 0, refHigh: 1, category: 'Hematology' },
  { name: 'ESR', unit: 'mm/hr', refLow: 0, refHigh: 20, category: 'Hematology' },
  
  // Chemistry - Liver
  { name: 'ALT (SGPT)', unit: 'U/L', refLow: 7, refHigh: 56, category: 'Liver Function' },
  { name: 'AST (SGOT)', unit: 'U/L', refLow: 10, refHigh: 40, category: 'Liver Function' },
  { name: 'Alkaline Phosphatase (ALP)', unit: 'U/L', refLow: 44, refHigh: 147, category: 'Liver Function' },
  { name: 'Total Bilirubin', unit: 'mg/dL', refLow: 0.1, refHigh: 1.2, category: 'Liver Function' },
  { name: 'Direct Bilirubin', unit: 'mg/dL', refLow: 0, refHigh: 0.3, category: 'Liver Function' },
  { name: 'GGT', unit: 'U/L', refLow: 9, refHigh: 48, category: 'Liver Function' },
  { name: 'Total Protein', unit: 'g/dL', refLow: 6.0, refHigh: 8.3, category: 'Liver Function' },
  { name: 'Albumin', unit: 'g/dL', refLow: 3.5, refHigh: 5.5, category: 'Liver Function' },
  
  // Chemistry - Kidney
  { name: 'Creatinine', unit: 'mg/dL', refLow: 0.7, refHigh: 1.3, category: 'Kidney Function' },
  { name: 'Blood Urea Nitrogen (BUN)', unit: 'mg/dL', refLow: 7, refHigh: 20, category: 'Kidney Function' },
  { name: 'Uric Acid', unit: 'mg/dL', refLow: 3.5, refHigh: 7.2, category: 'Kidney Function' },
  { name: 'eGFR', unit: 'mL/min/1.73m²', refLow: 90, refHigh: 120, category: 'Kidney Function' },
  
  // Electrolytes
  { name: 'Sodium (Na)', unit: 'mEq/L', refLow: 136, refHigh: 145, category: 'Electrolytes' },
  { name: 'Potassium (K)', unit: 'mEq/L', refLow: 3.5, refHigh: 5.0, category: 'Electrolytes' },
  { name: 'Chloride (Cl)', unit: 'mEq/L', refLow: 98, refHigh: 106, category: 'Electrolytes' },
  { name: 'Bicarbonate (HCO3)', unit: 'mEq/L', refLow: 22, refHigh: 29, category: 'Electrolytes' },
  { name: 'Calcium (Ca)', unit: 'mg/dL', refLow: 8.5, refHigh: 10.5, category: 'Electrolytes' },
  { name: 'Magnesium (Mg)', unit: 'mg/dL', refLow: 1.7, refHigh: 2.2, category: 'Electrolytes' },
  { name: 'Phosphorus (P)', unit: 'mg/dL', refLow: 2.5, refHigh: 4.5, category: 'Electrolytes' },
  
  // Glucose & Lipids
  { name: 'Fasting Blood Glucose', unit: 'mg/dL', refLow: 70, refHigh: 100, category: 'Glucose' },
  { name: 'Random Blood Glucose', unit: 'mg/dL', refLow: 70, refHigh: 140, category: 'Glucose' },
  { name: 'HbA1c', unit: '%', refLow: 4, refHigh: 5.6, category: 'Glucose' },
  { name: 'Total Cholesterol', unit: 'mg/dL', refLow: 0, refHigh: 200, category: 'Lipid Profile' },
  { name: 'HDL Cholesterol', unit: 'mg/dL', refLow: 40, refHigh: 60, category: 'Lipid Profile' },
  { name: 'LDL Cholesterol', unit: 'mg/dL', refLow: 0, refHigh: 100, category: 'Lipid Profile' },
  { name: 'Triglycerides', unit: 'mg/dL', refLow: 0, refHigh: 150, category: 'Lipid Profile' },
  { name: 'VLDL', unit: 'mg/dL', refLow: 5, refHigh: 40, category: 'Lipid Profile' },
  
  // Thyroid
  { name: 'TSH', unit: 'mIU/L', refLow: 0.4, refHigh: 4.0, category: 'Thyroid' },
  { name: 'Free T4 (FT4)', unit: 'ng/dL', refLow: 0.8, refHigh: 1.8, category: 'Thyroid' },
  { name: 'Free T3 (FT3)', unit: 'pg/mL', refLow: 2.3, refHigh: 4.2, category: 'Thyroid' },
  { name: 'Total T4', unit: 'µg/dL', refLow: 5.0, refHigh: 12.0, category: 'Thyroid' },
  { name: 'Total T3', unit: 'ng/dL', refLow: 80, refHigh: 200, category: 'Thyroid' },
  
  // Cardiac
  { name: 'Troponin I', unit: 'ng/mL', refLow: 0, refHigh: 0.04, category: 'Cardiac' },
  { name: 'CK-MB', unit: 'ng/mL', refLow: 0, refHigh: 5, category: 'Cardiac' },
  { name: 'BNP', unit: 'pg/mL', refLow: 0, refHigh: 100, category: 'Cardiac' },
  { name: 'LDH', unit: 'U/L', refLow: 140, refHigh: 280, category: 'Cardiac' },
  
  // Coagulation
  { name: 'PT (Prothrombin Time)', unit: 'seconds', refLow: 11, refHigh: 13.5, category: 'Coagulation' },
  { name: 'INR', unit: '', refLow: 0.8, refHigh: 1.1, category: 'Coagulation' },
  { name: 'aPTT', unit: 'seconds', refLow: 25, refHigh: 35, category: 'Coagulation' },
  { name: 'Fibrinogen', unit: 'mg/dL', refLow: 200, refHigh: 400, category: 'Coagulation' },
  { name: 'D-Dimer', unit: 'ng/mL', refLow: 0, refHigh: 500, category: 'Coagulation' },
  
  // Urinalysis
  { name: 'Urine pH', unit: '', refLow: 4.5, refHigh: 8.0, category: 'Urinalysis' },
  { name: 'Urine Specific Gravity', unit: '', refLow: 1.005, refHigh: 1.030, category: 'Urinalysis' },
  { name: 'Urine Protein', unit: 'mg/dL', refLow: 0, refHigh: 14, category: 'Urinalysis' },
  { name: 'Urine Glucose', unit: 'mg/dL', refLow: 0, refHigh: 0, category: 'Urinalysis' },
  
  // Infectious
  { name: 'CRP (C-Reactive Protein)', unit: 'mg/L', refLow: 0, refHigh: 10, category: 'Inflammatory' },
  { name: 'Procalcitonin', unit: 'ng/mL', refLow: 0, refHigh: 0.5, category: 'Inflammatory' },
  
  // Other
  { name: 'Malaria Parasite (MP)', unit: '', category: 'Microbiology' },
  { name: 'HIV 1/2 Antibody', unit: '', category: 'Serology' },
  { name: 'Hepatitis B Surface Antigen (HBsAg)', unit: '', category: 'Serology' },
  { name: 'Hepatitis C Antibody', unit: '', category: 'Serology' },
  { name: 'VDRL/RPR', unit: '', category: 'Serology' },
  { name: 'Widal Test', unit: '', category: 'Serology' },
  { name: 'Blood Group & Rh', unit: '', category: 'Blood Bank' },
  { name: 'Cross Match', unit: '', category: 'Blood Bank' },
  { name: 'Other', unit: '', category: 'Other' },
];

const getParameterOptions = (): { group: string; items: string[] }[] => {
  const groups = new Map<string, string[]>();
  for (const param of LAB_PARAMETERS) {
    const items = groups.get(param.category) || [];
    items.push(param.name);
    groups.set(param.category, items);
  }
  return Array.from(groups.entries()).map(([group, items]) => ({ group, items }));
};

const PARAMETER_OPTIONS = getParameterOptions();

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

function createEmptyResult(): ResultItem {
  return {
    id: generateId(),
    parameterName: '',
    value: '',
    unit: '',
    interpretation: 'N',
    comments: '',
  };
}

export function ResultEntry(props: ResultEntryProps): JSX.Element {
  const { order, onSuccess, onCancel } = props;
  const medplum = useMedplum();

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [results, setResults] = useState<ResultItem[]>([createEmptyResult()]);
  const [overallConclusion, setOverallConclusion] = useState('');
  const [existingReportId, setExistingReportId] = useState<string | undefined>();

  useEffect(() => {
    const loadExistingResults = async () => {
      if (!order.report || (order.report.status !== 'registered' && order.report.status !== 'cancelled')) {
        return;
      }

      setLoadingExisting(true);
      try {
        const observations = await medplum.searchResources('Observation', {
          'based-on': getReferenceString(order.order),
          _count: '50',
        });

        if (observations.length > 0) {
          const loadedResults: ResultItem[] = observations.map((obs) => {
            const name = obs.code?.text || '';
            let value = '';
            let unit = '';

            if (obs.valueQuantity) {
              value = obs.valueQuantity.value?.toString() || '';
              unit = obs.valueQuantity.unit || '';
            } else if (obs.valueString) {
              value = obs.valueString;
            }

            const refRange = obs.referenceRange?.[0];
            const interpretation = obs.interpretation?.[0]?.coding?.[0]?.code || 'N';
            const comments = obs.note?.[0]?.text || '';

            return {
              id: generateId(),
              parameterName: name,
              value,
              unit,
              referenceRangeLow: refRange?.low?.value,
              referenceRangeHigh: refRange?.high?.value,
              interpretation,
              comments,
            };
          });

          setResults(loadedResults);
        }

        setOverallConclusion(order.report.conclusion || '');
        setExistingReportId(order.report.id);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoadingExisting(false);
      }
    };

    loadExistingResults();
  }, [medplum, order]);

  const handleAddResult = useCallback(() => {
    setResults((prev) => [...prev, createEmptyResult()]);
  }, []);

  const handleRemoveResult = useCallback((id: string) => {
    setResults((prev) => {
      const filtered = prev.filter((r) => r.id !== id);
      return filtered.length === 0 ? [createEmptyResult()] : filtered;
    });
  }, []);

  const handleResultChange = useCallback(
    <K extends keyof ResultItem>(id: string, field: K, value: ResultItem[K]) => {
      setResults((prev) =>
        prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
      );
    },
    []
  );

  const handleParameterSelect = useCallback((id: string, parameterName: string | null) => {
    if (!parameterName) return;
    const param = LAB_PARAMETERS.find((p) => p.name === parameterName);
    setResults((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          parameterName,
          unit: param?.unit || r.unit,
          referenceRangeLow: param?.refLow,
          referenceRangeHigh: param?.refHigh,
        };
      })
    );
  }, []);

  // Auto-calculate interpretation based on reference range
  const calculateInterpretation = useCallback(
    (result: ResultItem): string => {
      const numValue = parseFloat(result.value);
      if (isNaN(numValue)) return 'N';

      const { referenceRangeLow, referenceRangeHigh } = result;

      if (referenceRangeLow !== undefined && referenceRangeHigh !== undefined) {
        // Check for critical values (20% beyond normal)
        const criticalLow = referenceRangeLow - (referenceRangeHigh - referenceRangeLow) * 0.2;
        const criticalHigh = referenceRangeHigh + (referenceRangeHigh - referenceRangeLow) * 0.2;

        if (numValue < criticalLow) return 'LL';
        if (numValue > criticalHigh) return 'HH';
        if (numValue < referenceRangeLow) return 'L';
        if (numValue > referenceRangeHigh) return 'H';
      }

      return 'N';
    },
    []
  );

  const handleValueChange = useCallback(
    (id: string, value: string) => {
      setResults((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const updated = { ...r, value };
          // Auto-calculate interpretation if reference range is set
          if (r.referenceRangeLow !== undefined || r.referenceRangeHigh !== undefined) {
            updated.interpretation = calculateInterpretation(updated);
          }
          return updated;
        })
      );
    },
    [calculateInterpretation]
  );

  const handleSave = useCallback(async () => {
    const validResults = results.filter((r) => r.parameterName && r.value);

    if (validResults.length === 0) {
      notifications.show({
        title: 'No Results',
        message: 'Please enter at least one result',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const profile = medplum.getProfile();
      const patientRef = order.patient ? createReference(order.patient) : undefined;
      const orderRef = createReference(order.order);
      const specimenRef = order.specimen ? createReference(order.specimen) : undefined;

      const existingObservations = await medplum.searchResources('Observation', {
        'based-on': getReferenceString(order.order),
        _count: '100',
      });
      for (const obs of existingObservations) {
        await medplum.deleteResource('Observation', obs.id!);
      }

      const existingReports = await medplum.searchResources('DiagnosticReport', {
        'based-on': getReferenceString(order.order),
        _count: '10',
      });
      for (const report of existingReports) {
        await medplum.deleteResource('DiagnosticReport', report.id!);
      }

      const observations: Observation[] = [];
      for (const result of validResults) {
        const observation: Observation = {
          resourceType: 'Observation',
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'laboratory',
                  display: 'Laboratory',
                },
              ],
            },
          ],
          code: {
            text: result.parameterName,
          },
          subject: patientRef,
          effectiveDateTime: now,
          performer: profile
            ? [createReference(profile as Practitioner)]
            : undefined,
          basedOn: [orderRef],
          specimen: specimenRef,
          interpretation: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
                  code: result.interpretation,
                  display: INTERPRETATION_OPTIONS.find((o) => o.value === result.interpretation)?.label,
                },
              ],
            },
          ],
          note: result.comments ? [{ text: result.comments }] : undefined,
        };

        // Set value based on type
        const numValue = parseFloat(result.value);
        if (!isNaN(numValue) && result.unit) {
          observation.valueQuantity = {
            value: numValue,
            unit: result.unit,
            system: 'http://unitsofmeasure.org',
          };
        } else {
          observation.valueString = result.value;
        }

        // Set reference range
        if (result.referenceRangeLow !== undefined || result.referenceRangeHigh !== undefined) {
          observation.referenceRange = [
            {
              low: result.referenceRangeLow !== undefined
                ? { value: result.referenceRangeLow, unit: result.unit }
                : undefined,
              high: result.referenceRangeHigh !== undefined
                ? { value: result.referenceRangeHigh, unit: result.unit }
                : undefined,
            },
          ];
        }

        const created = await medplum.createResource(observation);
        observations.push(created);
      }

      const report: DiagnosticReport = {
        resourceType: 'DiagnosticReport',
        status: 'registered',
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
                code: 'LAB',
                display: 'Laboratory',
              },
            ],
          },
        ],
        code: order.order.code || { text: getDisplayString(order.order) },
        subject: patientRef,
        effectiveDateTime: now,
        issued: now,
        performer: profile
          ? [createReference(profile as Practitioner)]
          : undefined,
        basedOn: [orderRef],
        specimen: specimenRef ? [specimenRef] : undefined,
        result: observations.map((obs) => createReference(obs)),
        conclusion: overallConclusion || undefined,
      };

      await medplum.createResource(report);

      notifications.show({
        title: 'Results Saved',
        message: 'Results saved as draft. You can continue editing or submit for validation.',
        color: 'green',
        icon: <IconCheck size={16} />,
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [results, overallConclusion, order, medplum, onSuccess, existingReportId]);

  const handleSubmitForValidation = useCallback(async () => {
    const validResults = results.filter((r) => r.parameterName && r.value);

    if (validResults.length === 0) {
      notifications.show({
        title: 'No Results',
        message: 'Please enter at least one result before submitting',
        color: 'yellow',
      });
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const profile = medplum.getProfile();
      const patientRef = order.patient ? createReference(order.patient) : undefined;
      const orderRef = createReference(order.order);
      const specimenRef = order.specimen ? createReference(order.specimen) : undefined;

      const existingObservations = await medplum.searchResources('Observation', {
        'based-on': getReferenceString(order.order),
        _count: '100',
      });
      for (const obs of existingObservations) {
        await medplum.deleteResource('Observation', obs.id!);
      }

      const existingReports = await medplum.searchResources('DiagnosticReport', {
        'based-on': getReferenceString(order.order),
        _count: '10',
      });
      for (const report of existingReports) {
        await medplum.deleteResource('DiagnosticReport', report.id!);
      }

      const observations: Observation[] = [];
      for (const result of validResults) {
        const observation: Observation = {
          resourceType: 'Observation',
          status: 'preliminary',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'laboratory',
                  display: 'Laboratory',
                },
              ],
            },
          ],
          code: { text: result.parameterName },
          subject: patientRef,
          effectiveDateTime: now,
          performer: profile ? [createReference(profile as Practitioner)] : undefined,
          basedOn: [orderRef],
          specimen: specimenRef,
          interpretation: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
                  code: result.interpretation,
                  display: INTERPRETATION_OPTIONS.find((o) => o.value === result.interpretation)?.label,
                },
              ],
            },
          ],
          note: result.comments ? [{ text: result.comments }] : undefined,
        };

        const numValue = parseFloat(result.value);
        if (!isNaN(numValue) && result.unit) {
          observation.valueQuantity = { value: numValue, unit: result.unit, system: 'http://unitsofmeasure.org' };
        } else {
          observation.valueString = result.value;
        }

        if (result.referenceRangeLow !== undefined || result.referenceRangeHigh !== undefined) {
          observation.referenceRange = [
            {
              low: result.referenceRangeLow !== undefined ? { value: result.referenceRangeLow, unit: result.unit } : undefined,
              high: result.referenceRangeHigh !== undefined ? { value: result.referenceRangeHigh, unit: result.unit } : undefined,
            },
          ];
        }

        const created = await medplum.createResource(observation);
        observations.push(created);
      }

      const report: DiagnosticReport = {
        resourceType: 'DiagnosticReport',
        status: 'preliminary',
        category: [
          {
            coding: [
              { system: 'http://terminology.hl7.org/CodeSystem/v2-0074', code: 'LAB', display: 'Laboratory' },
            ],
          },
        ],
        code: order.order.code || { text: getDisplayString(order.order) },
        subject: patientRef,
        effectiveDateTime: now,
        issued: now,
        performer: profile ? [createReference(profile as Practitioner)] : undefined,
        basedOn: [orderRef],
        specimen: specimenRef ? [specimenRef] : undefined,
        result: observations.map((obs) => createReference(obs)),
        conclusion: overallConclusion || undefined,
      };

      await medplum.createResource(report);

      notifications.show({
        title: 'Submitted for Validation',
        message: 'Results have been submitted for validation',
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSubmitting(false);
    }
  }, [results, overallConclusion, order, medplum, onSuccess, existingReportId]);

  const hasCriticalValues = results.some(
    (r) => r.interpretation === 'LL' || r.interpretation === 'HH'
  );

  return (
    <Card shadow="sm" padding="lg" radius="md" withBorder>
      <Stack gap="md">
        {/* Header */}
        <Group justify="space-between">
          <Group gap="xs">
            <IconFlask size={24} />
            <Title order={4}>Enter Lab Results</Title>
          </Group>
          {hasCriticalValues && (
            <Badge color="red" size="lg" variant="filled">
              Critical Values Present
            </Badge>
          )}
        </Group>

        {/* Order Info */}
        <Card withBorder padding="sm" bg="gray.0">
          <Group justify="space-between">
            <div>
              <Text size="sm" fw={500}>
                {order.patient?.name?.[0]
                  ? formatHumanName(order.patient.name[0])
                  : 'Unknown Patient'}
              </Text>
              <Text size="xs" c="dimmed">
                Test: {getDisplayString(order.order)}
              </Text>
              {order.specimen && (
                <Text size="xs" c="dimmed">
                  Specimen: {order.specimen.identifier?.[0]?.value || order.specimen.id}
                </Text>
              )}
            </div>
            <Badge color={order.order.priority === 'stat' ? 'red' : 'blue'}>
              {order.order.priority?.toUpperCase() || 'ROUTINE'}
            </Badge>
          </Group>
        </Card>

        <Divider label="Results" labelPosition="left" />

        {loadingExisting ? (
          <Stack gap="sm">
            <Skeleton height={80} />
            <Skeleton height={80} />
          </Stack>
        ) : (
        <Stack gap="sm">
          {results.map((result, index) => (
            <Card key={result.id} withBorder padding="sm">
              <Stack gap="xs">
                <Group align="flex-end">
                  <Select
                    label={index === 0 ? 'Parameter Name' : undefined}
                    placeholder="Select parameter..."
                    data={PARAMETER_OPTIONS}
                    value={result.parameterName || null}
                    onChange={(value) => handleParameterSelect(result.id, value)}
                    searchable
                    clearable
                    style={{ flex: 2 }}
                    required
                  />
                  <TextInput
                    label={index === 0 ? 'Value' : undefined}
                    placeholder="Result value"
                    value={result.value}
                    onChange={(e) => handleValueChange(result.id, e.target.value)}
                    style={{ flex: 1 }}
                    required
                  />
                  <TextInput
                    label={index === 0 ? 'Unit' : undefined}
                    placeholder="e.g., g/dL"
                    value={result.unit}
                    onChange={(e) => handleResultChange(result.id, 'unit', e.target.value)}
                    style={{ width: 100 }}
                  />
                  <Button
                    variant="subtle"
                    color="red"
                    size="sm"
                    onClick={() => handleRemoveResult(result.id)}
                    disabled={results.length === 1}
                  >
                    <IconTrash size={16} />
                  </Button>
                </Group>

                <Group>
                  <NumberInput
                    label="Ref. Low"
                    placeholder="Min"
                    value={result.referenceRangeLow}
                    onChange={(val) =>
                      handleResultChange(result.id, 'referenceRangeLow', val as number | undefined)
                    }
                    size="xs"
                    style={{ width: 100 }}
                  />
                  <NumberInput
                    label="Ref. High"
                    placeholder="Max"
                    value={result.referenceRangeHigh}
                    onChange={(val) =>
                      handleResultChange(result.id, 'referenceRangeHigh', val as number | undefined)
                    }
                    size="xs"
                    style={{ width: 100 }}
                  />
                  <NativeSelect
                    label="Interpretation"
                    value={result.interpretation}
                    onChange={(e) => handleResultChange(result.id, 'interpretation', e.target.value)}
                    data={INTERPRETATION_OPTIONS}
                    size="xs"
                    style={{ width: 150 }}
                  />
                  <TextInput
                    label="Comments"
                    placeholder="Optional comments"
                    value={result.comments}
                    onChange={(e) => handleResultChange(result.id, 'comments', e.target.value)}
                    size="xs"
                    style={{ flex: 1 }}
                  />
                </Group>
              </Stack>
            </Card>
          ))}

          <Button
            variant="light"
            leftSection={<IconPlus size={16} />}
            onClick={handleAddResult}
          >
            Add Result Parameter
          </Button>
        </Stack>
        )}

        {/* Overall Conclusion */}
        <Textarea
          label="Overall Conclusion / Comments"
          placeholder="Summary or interpretation of results..."
          value={overallConclusion}
          onChange={(e) => setOverallConclusion(e.target.value)}
          rows={3}
        />

        {/* Actions */}
        <Group justify="flex-end" mt="md">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving || submitting}>
              Cancel
            </Button>
          )}
          <Button
            variant="light"
            onClick={handleSave}
            loading={saving}
            disabled={submitting}
          >
            Save Draft
          </Button>
          <Button
            onClick={handleSubmitForValidation}
            loading={submitting}
            disabled={saving}
            color={hasCriticalValues ? 'red' : 'blue'}
          >
            Submit for Validation
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
