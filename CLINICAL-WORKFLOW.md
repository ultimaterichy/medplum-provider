# Clinical Consultation Workflow

This document outlines the standard clinical consultation workflow for outpatient healthcare settings, based on FHIR standards and EMR best practices.

## Table of Contents

- [Overview](#overview)
- [Workflow Steps](#workflow-steps)
- [FHIR Resources](#fhir-resources)
- [Data Capture Requirements](#data-capture-requirements)
- [Best Practices](#best-practices)
- [Implementation Considerations](#implementation-considerations)

---

## Overview

The clinical consultation workflow covers the complete patient journey from arrival to discharge in an outpatient setting. Each step maps to specific FHIR resources and data capture requirements.

### Workflow Diagram

```
┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│  Check-in/  │───▶│   Triage/   │───▶│   Doctor    │───▶│ Lab/Imaging │
│Registration │    │   Vitals    │    │Consultation │    │   Orders    │
└─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
                                                                │
┌─────────────┐    ┌─────────────┐    ┌─────────────┐           │
│  Discharge  │◀───│  Follow-up  │◀───│   Billing/  │◀───┬──────┘
│             │    │ Scheduling  │    │   Charges   │    │
└─────────────┘    └─────────────┘    └─────────────┘    │
                                                         │
                                      ┌─────────────┐    │
                                      │Prescriptions│◀───┘
                                      └─────────────┘
```

### Encounter Status Flow

```
planned → arrived → in-progress → finished
                         │
                         └──────→ cancelled (if applicable)
```

---

## Workflow Steps

### 1. Patient Check-in/Registration

**Process**: Patient arrival verification, appointment confirmation, demographic updates

**FHIR Resources**:
- `Appointment` - Status update to `arrived`
- `Encounter` - Creation with status `arrived`
- `Patient` - Demographic updates if needed

**Key Data Elements**:
- Patient identifier (MRN)
- Appointment confirmation
- Insurance verification
- Contact information updates
- Consent forms (HIPAA, treatment)
- Payment method collection

**UI Considerations**:
- Quick patient lookup by MRN, name, or phone
- Appointment list for the day
- Insurance card scanning
- Digital consent forms

---

### 2. Triage/Vitals Capture

**Process**: Priority assessment, vital signs measurement, initial screening

**FHIR Resources**:
- `Observation` - Vital signs with LOINC codes
- `Encounter` - Priority/class updates
- `QuestionnaireResponse` - Triage protocols

**Vital Signs (LOINC Codes)**:

| Vital Sign | LOINC Code | Unit |
|------------|------------|------|
| Blood Pressure (Systolic) | 8480-6 | mmHg |
| Blood Pressure (Diastolic) | 8462-4 | mmHg |
| Blood Pressure (Panel) | 85354-9 | - |
| Temperature | 8310-5 | °C / °F |
| Pulse Rate | 8867-4 | bpm |
| Respiratory Rate | 9279-1 | breaths/min |
| Oxygen Saturation (SpO2) | 59408-5 | % |
| Pain Scale | 72514-3 | 0-10 |
| Height | 8302-2 | cm / in |
| Weight | 29463-7 | kg / lb |
| BMI | 39156-5 | kg/m² |

**Triage Priority Levels**:

| Level | Color | Description | Response Time |
|-------|-------|-------------|---------------|
| 1 | Red | Resuscitation | Immediate |
| 2 | Orange | Emergency | < 10 min |
| 3 | Yellow | Urgent | < 30 min |
| 4 | Green | Semi-urgent | < 60 min |
| 5 | Blue | Non-urgent | < 120 min |

---

### 3. Doctor Consultation

**Process**: Clinical assessment, diagnosis formulation, treatment planning

**FHIR Resources**:
- `ClinicalImpression` - Provider's assessment
- `Condition` - Diagnoses and problems
- `Encounter` - Status update to `in-progress`
- `DiagnosticReport` - Test result interpretation

**SOAP Note Structure**:

```
┌─────────────────────────────────────────────────────────────┐
│ SUBJECTIVE                                                  │
│ ─────────                                                   │
│ • Chief Complaint: [Patient's main concern]                 │
│ • History of Present Illness (HPI)                          │
│ • Review of Systems (ROS)                                   │
│ • Past Medical History                                      │
│ • Medications & Allergies                                   │
├─────────────────────────────────────────────────────────────┤
│ OBJECTIVE                                                   │
│ ─────────                                                   │
│ • Vital Signs                                               │
│ • Physical Examination Findings                             │
│ • Lab/Imaging Results                                       │
├─────────────────────────────────────────────────────────────┤
│ ASSESSMENT                                                  │
│ ──────────                                                  │
│ • Primary Diagnosis (ICD-10)                                │
│ • Differential Diagnoses                                    │
│ • Clinical Impressions                                      │
├─────────────────────────────────────────────────────────────┤
│ PLAN                                                        │
│ ────                                                        │
│ • Treatment Plan                                            │
│ • Medications Prescribed                                    │
│ • Orders (Labs, Imaging, Procedures)                        │
│ • Referrals                                                 │
│ • Follow-up Instructions                                    │
│ • Patient Education                                         │
└─────────────────────────────────────────────────────────────┘
```

---

### 4. Lab/Imaging Orders

**Process**: Diagnostic test ordering, specimen collection coordination

**FHIR Resources**:
- `ServiceRequest` - Lab/imaging orders
- `Task` - Workflow tracking
- `Specimen` - Sample collection details
- `DiagnosticReport` - Results

**ServiceRequest Elements**:

| Field | Description | Code System |
|-------|-------------|-------------|
| code | Requested procedure | SNOMED CT / LOINC |
| intent | Order intent | `order`, `plan`, `proposal` |
| priority | Urgency level | `routine`, `urgent`, `stat`, `asap` |
| reasonCode | Clinical indication | ICD-10 / SNOMED CT |
| specimen | Sample requirements | - |
| performer | Performing lab/facility | - |

**Order Workflow**:

```
ServiceRequest created (status: active)
        │
        ▼
Task created (status: requested)
        │
        ▼
Specimen collected (if applicable)
        │
        ▼
Task updated (status: in-progress)
        │
        ▼
DiagnosticReport received
        │
        ▼
ServiceRequest completed (status: completed)
```

---

### 5. Prescriptions

**Process**: Medication ordering, dosage instructions, pharmacy coordination

**FHIR Resources**:
- `MedicationRequest` - Prescription orders
- `Medication` - Drug details
- `MedicationAdministration` - In-facility administration
- `MedicationDispense` - Pharmacy dispensing

**MedicationRequest Elements**:

| Field | Description | Code System |
|-------|-------------|-------------|
| medication | Drug name/code | RxNorm |
| dosageInstruction | How to take | - |
| dispenseRequest | Quantity, refills | - |
| substitution | Generic allowed | - |
| reasonCode | Indication | ICD-10 |

**Dosage Instruction Components**:
- Dose quantity (e.g., 500 mg)
- Route (oral, IV, topical, etc.)
- Frequency (e.g., twice daily)
- Duration (e.g., 7 days)
- Timing (with meals, at bedtime)
- Max dose per period
- PRN (as needed) instructions

---

### 6. Billing/Charges

**Process**: Service documentation, charge capture, claim preparation

**FHIR Resources**:
- `ChargeItem` - Individual service charges
- `Claim` - Insurance claims
- `Coverage` - Insurance information
- `Account` - Patient financial account
- `Invoice` - Patient bills

**ChargeItem Elements**:

| Field | Description | Code System |
|-------|-------------|-------------|
| code | Service/procedure | CPT / HCPCS |
| quantity | Units | - |
| priceOverride | Charge amount | - |
| context | Related encounter | - |
| service | Related ServiceRequest | - |

**Billing Workflow**:

```
Services rendered
        │
        ▼
ChargeItems created (auto or manual)
        │
        ▼
Coverage verified
        │
        ▼
Claim generated
        │
        ▼
Claim submitted to payer
        │
        ▼
Payment/EOB received
        │
        ▼
Patient responsibility calculated
        │
        ▼
Invoice/Statement generated
```

---

### 7. Follow-up Scheduling

**Process**: Return visit planning, ongoing care coordination

**FHIR Resources**:
- `Appointment` - Future visits
- `CarePlan` - Ongoing care instructions
- `ServiceRequest` - Future referrals

**Key Data**:
- Follow-up timing (days/weeks/months)
- Reason for follow-up
- Preferred provider
- Care instructions between visits
- Referral requirements

---

### 8. Discharge

**Process**: Visit completion, documentation finalization, patient education

**FHIR Resources**:
- `Encounter` - Status: `finished`
- `Composition` - Visit summary
- `DocumentReference` - Discharge documents
- `Provenance` - Provider signature

**Discharge Checklist**:
- [ ] Clinical documentation complete
- [ ] All orders placed/completed
- [ ] Prescriptions sent to pharmacy
- [ ] Follow-up scheduled
- [ ] Patient education provided
- [ ] Discharge instructions given
- [ ] Provider signature obtained

---

## FHIR Resources

### Core Resources by Category

#### Encounter Management
| Resource | Purpose |
|----------|---------|
| `Encounter` | Central visit tracking |
| `Appointment` | Scheduling |
| `EpisodeOfCare` | Longitudinal care tracking |

#### Clinical Documentation
| Resource | Purpose |
|----------|---------|
| `ClinicalImpression` | Provider assessment |
| `Condition` | Diagnoses/problems |
| `Observation` | Vitals, measurements |
| `DiagnosticReport` | Test results |
| `Composition` | Clinical documents |

#### Order Management
| Resource | Purpose |
|----------|---------|
| `ServiceRequest` | Lab/imaging/procedure orders |
| `MedicationRequest` | Prescriptions |
| `Task` | Workflow tracking |
| `Specimen` | Sample tracking |

#### Financial
| Resource | Purpose |
|----------|---------|
| `ChargeItem` | Service charges |
| `Claim` | Insurance claims |
| `Coverage` | Insurance info |
| `Account` | Patient account |
| `Invoice` | Patient bills |

#### Supporting
| Resource | Purpose |
|----------|---------|
| `Patient` | Patient demographics |
| `Practitioner` | Provider info |
| `Organization` | Facility info |
| `Location` | Physical locations |
| `Provenance` | Audit/signatures |

---

## Data Capture Requirements

### Terminology Standards

| Domain | Code System | Example |
|--------|-------------|---------|
| Diagnoses | ICD-10-CM | J06.9 (Acute upper respiratory infection) |
| Procedures | CPT / HCPCS | 99213 (Office visit, established) |
| Lab Tests | LOINC | 2339-0 (Glucose, blood) |
| Medications | RxNorm | 313782 (Acetaminophen 500mg tablet) |
| Clinical Findings | SNOMED CT | 386661006 (Fever) |
| Vital Signs | LOINC | 8867-4 (Heart rate) |

### Required vs Optional Data

#### Always Required
- Patient identifier
- Encounter date/time
- Provider identifier
- Primary diagnosis (for billing)
- Service codes (for billing)

#### Conditionally Required
- Vital signs (per protocol)
- Specimen details (for lab orders)
- Prior authorization (per payer)

#### Optional but Recommended
- Secondary diagnoses
- Clinical notes
- Patient instructions
- Follow-up plan

---

## Best Practices

### Workflow Optimization

1. **Streamlined Check-in**
   - Digital kiosks reduce wait times by up to 83%
   - Pre-visit registration via patient portal
   - Insurance verification before arrival

2. **Triage Integration**
   - Automated priority assessment
   - Color-coded urgency visualization
   - Real-time queue management

3. **Documentation Efficiency**
   - SOAP note templates
   - Voice-to-text capabilities
   - Smart phrase/macro expansion
   - Auto-population from previous visits

4. **Order Management**
   - Favorite/common order sets
   - Protocol-based ordering
   - Real-time result notification

### Clinical Decision Support

- **Alerts**: Drug interactions, allergies, abnormal values
- **Reminders**: Preventive care, follow-up due
- **Guidelines**: Evidence-based protocols
- **Calculators**: BMI, GFR, risk scores

### Quality & Safety

- **Documentation Standards**: Timely completion requirements
- **Signature Workflows**: Provider attestation
- **Audit Trails**: Comprehensive logging
- **Medication Safety**: 5 rights verification

---

## Implementation Considerations

### Technology Requirements

| Component | Purpose |
|-----------|---------|
| FHIR R4+ Server | Resource storage and API |
| Integration Engine | Lab, pharmacy, billing interfaces |
| Mobile Devices | Point-of-care documentation |
| Analytics Platform | Workflow monitoring |

### Regulatory Compliance

| Regulation | Requirement |
|------------|-------------|
| HIPAA | Patient privacy and data security |
| 21 CFR Part 11 | Electronic signatures and audit trails |
| Meaningful Use | Certified EHR functionality |
| TEFCA/USCDI | Interoperability standards |

### User Experience Principles

1. **Workflow Alignment**: Match clinical processes
2. **Minimal Clicks**: Reduce documentation burden
3. **Contextual Help**: Built-in guidance
4. **Offline Capability**: Function during network issues
5. **Mobile-First**: Tablet-friendly interfaces

---

## Appendix: Status Codes Reference

### Encounter Status
| Status | Description |
|--------|-------------|
| `planned` | Scheduled, not yet started |
| `arrived` | Patient has arrived |
| `triaged` | Triage complete |
| `in-progress` | Consultation ongoing |
| `onleave` | Patient temporarily away |
| `finished` | Visit complete |
| `cancelled` | Visit cancelled |

### ServiceRequest Status
| Status | Description |
|--------|-------------|
| `draft` | Order being prepared |
| `active` | Order placed |
| `on-hold` | Order paused |
| `completed` | Order fulfilled |
| `cancelled` | Order cancelled |
| `entered-in-error` | Order was mistake |

### Task Status
| Status | Description |
|--------|-------------|
| `requested` | Task created |
| `received` | Task acknowledged |
| `accepted` | Task accepted |
| `in-progress` | Work ongoing |
| `completed` | Task done |
| `failed` | Task failed |
| `cancelled` | Task cancelled |
