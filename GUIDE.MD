# Nigeria EMR Implementation Guide

## Agent Instructions for Building Complete Healthcare System from Medplum Provider

---

## Purpose

This document provides structured instructions for an AI agent to build a comprehensive healthcare system using the Medplum Provider starter pack. Follow each phase sequentially, completing all tasks before proceeding.

---

## Pre-Implementation Checklist

Before beginning, verify the following:

```
□ Medplum server accessible (self-hosted or cloud)
□ Medplum client credentials available
□ Node.js 18+ installed
□ Git installed
□ Nigerian service API keys ready (Paystack, Termii)
□ Target deployment environment identified
```

---

## Phase 1: Project Initialization

### Task 1.1: Configure

```
ACTION: Create environment configuration
FILE: .env
CONTENTS:
- MEDPLUM_BASE_URL (required)
- MEDPLUM_CLIENT_ID (required)
- MEDPLUM_CLIENT_SECRET (required)
- PAYSTACK_SECRET_KEY (required for payments)
- PAYSTACK_PUBLIC_KEY (required for payments)
- TERMII_API_KEY (required for SMS)
- TERMII_SENDER_ID (default: HOSPITAL)
```

### Task 1.2: Project Structure Setup

```
ACTION: Create directory structure
CREATE_DIRECTORIES:
- src/components/reception
- src/components/clinical
- src/components/pharmacy
- src/components/laboratory
- src/components/imaging
- src/components/inpatient
- src/components/billing
- src/components/admin
- src/components/common
- src/hooks
- src/utils
- src/types
- src/bots
- medplum/seeds
```

### Task 1.3: Type Definitions

```
ACTION: Create TypeScript interfaces
FILE: src/types/nigeria-emr.ts

DEFINE_INTERFACES:
- NigeriaPatient (extends Patient with local fields)
- QueueItem
- TriageLevel
- BedStatus
- PaymentMethod
- InsuranceType
```

---

## Phase 2: Seed Data Configuration

### Task 2.1: Organization Structure

```
ACTION: Create organization seed data
FILE: medplum/seeds/organization.json

CREATE_RESOURCES:
1. Root Organization (Hospital)
   - name: [Hospital Name]
   - type: Healthcare Provider
   - address: Nigerian address format

2. Department Organizations (children of root):
   - Outpatient Department (OPD)
   - Emergency Department
   - Inpatient Services
   - Laboratory
   - Pharmacy
   - Radiology
   - Administration
```

### Task 2.2: Locations

```
ACTION: Create location seed data
FILE: medplum/seeds/locations.json

CREATE_RESOURCES:
1. Building locations
2. Department locations (linked to organizations)
3. Consulting rooms (status: active)
4. Ward locations with bed sub-locations
   - Include bed number, ward, status fields
5. Procedure rooms
6. Waiting areas
```

### Task 2.3: Staff Roles

```
ACTION: Create practitioner role definitions
FILE: medplum/seeds/roles.json

CREATE_RESOURCES:
PractitionerRole templates for:
- Doctor (General)
- Doctor (Specialist) - cardiology, pediatrics, surgery, etc.
- Nurse
- Lab Technician
- Lab Scientist
- Pharmacist
- Radiologist
- Radiology Technician
- Receptionist
- Billing Officer
- Administrator
```

### Task 2.4: Service Catalogs

```
ACTION: Create service catalog
FILE: medplum/seeds/services.json

CREATE_RESOURCES:
1. Lab Test Catalog (ActivityDefinition)
   FIELDS: code, name, sample_type, container, reference_ranges, price, tat
   INCLUDE: CBC, LFT, RFT, Urinalysis, Malaria, HIV, Hepatitis, etc.

2. Imaging Services (ActivityDefinition)
   INCLUDE: X-ray types, Ultrasound types, CT scans, MRI

3. Procedure Catalog (ActivityDefinition)
   INCLUDE: Common procedures with pricing

4. Consultation Types (ActivityDefinition)
   INCLUDE: General, Specialist, Follow-up, Emergency
```

### Task 2.5: Medication Catalog

```
ACTION: Create medication catalog
FILE: medplum/seeds/medications.json

CREATE_RESOURCES:
Medication resources for common drugs:
- Include generic name, brand names
- Dosage forms (tablet, capsule, syrup, injection)
- Strengths
- Unit pricing
- Stock tracking identifiers
```

### Task 2.6: Access Policies

```
ACTION: Create access control policies
FILE: medplum/seeds/access-policies.json

CREATE_POLICIES:
1. Receptionist Policy
   - Patient: create, read
   - Appointment: create, read, update
   - Encounter: create (registration only)
   - Coverage: create, read

2. Doctor Policy
   - Patient: read
   - Encounter: create, read, update
   - Observation: create, read, update
   - Condition: create, read, update
   - MedicationRequest: create, read
   - ServiceRequest: create, read
   - DiagnosticReport: read

3. Nurse Policy
   - Patient: read
   - Encounter: read, update
   - Observation: create, read
   - MedicationAdministration: create, read

4. Lab Technician Policy
   - Patient: read (limited fields)
   - ServiceRequest: read (lab orders only)
   - Specimen: create, read, update
   - DiagnosticReport: create, read, update
   - Observation: create, read

5. Pharmacist Policy
   - Patient: read (limited fields)
   - MedicationRequest: read, update
   - MedicationDispense: create, read, update
   - Medication: read, update (inventory)

6. Billing Officer Policy
   - Patient: read (demographics only)
   - Encounter: read
   - Invoice: create, read, update
   - PaymentReconciliation: create, read
   - Coverage: read

7. Administrator Policy
   - Full access all resources
```

---

## Phase 3: Core Components

### Task 3.1: Common Components

```
ACTION: Create shared UI components
DIRECTORY: src/components/common

CREATE_COMPONENTS:
1. PatientSearch
   - Search by name, MRN, phone
   - Debounced input
   - Result display with key info
   - onSelect callback

2. PatientBanner
   - Display patient header info
   - Name, MRN, age, gender
   - Allergies warning
   - Insurance status

3. NigeriaAddressForm
   - State dropdown (all 36 states + FCT)
   - LGA dropdown (filtered by state)
   - Street address field

4. NigeriaPhoneInput
   - +234 prefix handling
   - Format validation

5. QueueStatusBadge
   - Color-coded status display
   - waiting, in-progress, completed, no-show

6. PriorityIndicator
   - Triage level display
   - Red, Orange, Yellow, Green, Blue

7. PaymentStatusBadge
   - paid, partial, unpaid, insurance-pending

8. LoadingSpinner
9. ErrorBoundary
10. ConfirmationDialog
```

### Task 3.2: Reception Module

```
ACTION: Create reception components
DIRECTORY: src/components/reception

CREATE_COMPONENTS:
1. PatientRegistration
   SECTIONS:
   - Personal Information (name, gender, DOB, photo)
   - Contact Information (phone, email, address)
   - Emergency Contact (name, phone, relationship)
   - Insurance Information (NHIA number, HMO details)
   
   BEHAVIOR:
   - Generate MRN on submit
   - Create Patient resource
   - Create Coverage if insurance provided
   - Trigger welcome SMS bot

2. AppointmentBooking
   FEATURES:
   - Department selection
   - Doctor selection (filtered by department)
   - Date picker (respect schedule)
   - Time slot selection (from available Slots)
   - Appointment type selection
   - Notes field
   
   BEHAVIOR:
   - Check doctor availability
   - Create Appointment resource
   - Update Slot status
   - Trigger confirmation SMS

3. PatientCheckIn
   FEATURES:
   - Search for patient with appointment
   - Display appointment details
   - Payment collection option
   - Queue assignment
   
   BEHAVIOR:
   - Update Appointment status to arrived
   - Create Encounter resource
   - Assign queue number
   - Add to department queue

4. QueueDisplay
   FEATURES:
   - Filter by department
   - Show queue number, patient name, status
   - Estimated wait time
   - Call next functionality
   - Real-time updates (subscription)

5. QueuePublicDisplay
   FEATURES:
   - Large format for waiting area screens
   - Current serving numbers by department
   - Next in queue
   - Auto-refresh
```

### Task 3.3: Clinical Module

```
ACTION: Create clinical components
DIRECTORY: src/components/clinical

CREATE_COMPONENTS:
1. DoctorDashboard
   SECTIONS:
   - My Queue (patients waiting for this doctor)
   - In Progress (current consultations)
   - Pending Results (labs/imaging to review)
   - Recent Patients (last 10 seen)
   
   ACTIONS:
   - Call next patient
   - View patient chart
   - Resume consultation

2. PatientChart
   TABS:
   - Summary (demographics, allergies, conditions)
   - Visits (encounter history)
   - Vitals (trends and current)
   - Medications (current and past)
   - Lab Results (with trends)
   - Imaging (with viewer links)
   - Documents (uploaded files)
   
   BEHAVIOR:
   - Load all related resources on mount
   - Subscription for real-time updates

3. ConsultationForm
   SECTIONS:
   - Chief Complaint (free text)
   - History of Present Illness
   - Vitals Entry (BP, Temp, Pulse, RR, SpO2, Weight, Height)
   - Physical Examination
   - Assessment (diagnosis selection with ICD-10)
   - Plan
     - Prescriptions (link to PrescriptionBuilder)
     - Lab Orders (link to LabOrderForm)
     - Imaging Orders (link to ImagingOrderForm)
     - Referrals (link to ReferralForm)
     - Follow-up scheduling
   - Patient Instructions
   
   BEHAVIOR:
   - Auto-save draft
   - Create/update Encounter
   - Create Observations for vitals
   - Create Conditions for diagnoses
   - Handle all order creation

4. VitalsEntry
   FIELDS:
   - Blood Pressure (systolic/diastolic)
   - Temperature (with unit toggle C/F)
   - Pulse Rate
   - Respiratory Rate
   - Oxygen Saturation
   - Weight (with unit toggle kg/lb)
   - Height (with unit toggle cm/ft)
   - Pain Scale (0-10)
   - Blood Glucose (if applicable)
   
   BEHAVIOR:
   - Calculate BMI automatically
   - Highlight abnormal values
   - Create Observation resources

5. PrescriptionBuilder
   FEATURES:
   - Medication search (from catalog)
   - Dosage selection
   - Frequency selection
   - Duration input
   - Route selection
   - Instructions field
   - Add multiple medications
   
   BEHAVIOR:
   - Drug interaction check
   - Allergy check
   - Create MedicationRequest resources
   - Send to pharmacy queue

6. LabOrderForm
   FEATURES:
   - Test search (from catalog)
   - Test panel selection
   - Priority selection (routine, urgent, stat)
   - Clinical notes for lab
   
   BEHAVIOR:
   - Calculate estimated cost
   - Create ServiceRequest resources
   - Add to lab queue

7. ImagingOrderForm
   FEATURES:
   - Imaging type selection
   - Body part specification
   - Clinical indication
   - Priority selection
   
   BEHAVIOR:
   - Create ServiceRequest resources
   - Add to radiology queue

8. ReferralForm
   FEATURES:
   - Referral type (internal/external)
   - Specialty/department selection
   - Doctor selection (if internal)
   - External facility details
   - Clinical summary
   - Urgency level
   
   BEHAVIOR:
   - Create ServiceRequest (intent: order)
   - Generate referral letter PDF
```

### Task 3.4: Emergency/Triage Module

```
ACTION: Create emergency components
DIRECTORY: src/components/clinical/emergency

CREATE_COMPONENTS:
1. TriageForm
   SECTIONS:
   - Quick Registration (minimal fields)
   - Chief Complaint
   - Vital Signs
   - Triage Assessment
   - Priority Assignment
   
   TRIAGE_LEVELS:
   - 1 (Red): Resuscitation - Immediate
   - 2 (Orange): Emergency - <10 min
   - 3 (Yellow): Urgent - <30 min
   - 4 (Green): Standard - <60 min
   - 5 (Blue): Non-urgent - <120 min
   
   BEHAVIOR:
   - Create Patient if new
   - Create Encounter (class: EMER)
   - Create Flag for priority
   - Add to emergency queue

2. EmergencyQueue
   FEATURES:
   - Sorted by triage priority
   - Time waiting display
   - Escalation alerts (exceeded target time)
   - Real-time updates
   
3. ResuscitationRecord
   FEATURES:
   - Timeline-based documentation
   - Medication administration log
   - Procedure log
   - Team member documentation
   - Outcome recording
```

### Task 3.5: Inpatient Module

```
ACTION: Create inpatient components
DIRECTORY: src/components/inpatient

CREATE_COMPONENTS:
1. BedManagement
   FEATURES:
   - Visual ward layout
   - Bed status indicators (available, occupied, reserved, cleaning, maintenance)
   - Drag-and-drop bed assignment
   - Filter by ward/unit
   - Bed details on click
   
   BEHAVIOR:
   - Real-time status updates
   - Update Location resources

2. AdmissionForm
   SECTIONS:
   - Patient selection
   - Admitting diagnosis
   - Attending doctor assignment
   - Bed selection
   - Admission type (elective, emergency, transfer)
   - Expected duration
   - Special requirements
   
   BEHAVIOR:
   - Create Encounter (class: IMP)
   - Update bed status
   - Notify ward staff

3. WardDashboard
   FEATURES:
   - All patients in ward
   - Pending tasks per patient
   - Medication due times
   - Vital signs due
   - Doctor rounds schedule
   - Discharge planning status

4. NursingStation
   TABS:
   - Patient List
   - Medication Administration
   - Vitals Recording
   - Nursing Notes
   - Task List
   
   BEHAVIOR:
   - Create MedicationAdministration records
   - Create Observation resources
   - Create DocumentReference for notes

5. DischargeForm
   SECTIONS:
   - Discharge diagnosis
   - Discharge summary
   - Medications to continue
   - Follow-up appointments
   - Patient instructions
   - Discharge destination
   
   BEHAVIOR:
   - Update Encounter status
   - Release bed
   - Generate discharge summary PDF
   - Schedule follow-up
   - Trigger discharge SMS
```

### Task 3.6: Laboratory Module

```
ACTION: Create laboratory components
DIRECTORY: src/components/laboratory

CREATE_COMPONENTS:
1. LabDashboard
   SECTIONS:
   - Orders Queue (new orders)
   - Samples Pending Collection
   - In Processing
   - Results Pending Validation
   - Completed Today
   
   STATS:
   - Orders received today
   - Samples collected
   - Results released
   - Average TAT

2. SampleCollection
   FEATURES:
   - Order details display
   - Barcode/label generation
   - Collection confirmation
   - Sample rejection (with reason)
   - Multiple samples per order handling
   
   BEHAVIOR:
   - Create Specimen resource
   - Update ServiceRequest status
   - Print sample label

3. LabWorklist
   FEATURES:
   - Filter by test type
   - Filter by priority
   - Batch selection
   - Status updates
   - Time tracking

4. ResultEntry
   FEATURES:
   - Test-specific input forms
   - Reference range display
   - Abnormal flagging (auto and manual)
   - Comments field
   - Attach images/documents
   
   BEHAVIOR:
   - Create DiagnosticReport
   - Create Observation for each result
   - Flag critical values
   - Auto-notify for critical results

5. ResultValidation
   FEATURES:
   - Review entered results
   - Edit capability
   - Approve/reject actions
   - Validation comments
   
   BEHAVIOR:
   - Update DiagnosticReport status
   - Trigger notification on approval
   - Send SMS to patient

6. LabInventory
   FEATURES:
   - Reagent stock tracking
   - Expiry monitoring
   - Reorder alerts
   - Usage logging
```

### Task 3.7: Pharmacy Module

```
ACTION: Create pharmacy components
DIRECTORY: src/components/pharmacy

CREATE_COMPONENTS:
1. PharmacyDashboard
   SECTIONS:
   - Prescription Queue
   - Processing
   - Ready for Pickup
   - Completed Today
   
   ALERTS:
   - Low stock items
   - Expiring items
   - Pending for >30 min

2. PrescriptionQueue
   FEATURES:
   - Patient name and MRN
   - Prescriber name
   - Medication list summary
   - Priority indicator
   - Time in queue
   - Actions: Process, Hold, Query

3. DispensingForm
   SECTIONS:
   - Prescription details
   - Stock verification
   - Quantity to dispense
   - Batch/lot selection
   - Patient instructions
   - Cost calculation
   - Payment status
   
   BEHAVIOR:
   - Check drug interactions
   - Verify stock availability
   - Create MedicationDispense
   - Update inventory
   - Print label
   - Record payment

4. DrugInventory
   FEATURES:
   - Stock list with quantities
   - Expiry date tracking
   - Reorder level alerts
   - Batch tracking
   - Stock adjustment
   - Stock transfer between locations
   
   BEHAVIOR:
   - Create SupplyDelivery for receipts
   - Update InventoryReport

5. DrugCatalog
   FEATURES:
   - View all medications
   - Add new medications
   - Update pricing
   - Set reorder levels
   - Manage alternatives
```

### Task 3.8: Radiology/Imaging Module

```
ACTION: Create imaging components
DIRECTORY: src/components/imaging

CREATE_COMPONENTS:
1. RadiologyWorklist
   FEATURES:
   - Pending imaging orders
   - Priority sorting
   - Filter by modality
   - Patient details
   - Clinical indication
   
   ACTIONS:
   - Mark in progress
   - Complete study
   - Cancel with reason

2. ImageViewer
   INTEGRATION: OHIF Viewer
   FEATURES:
   - Embed OHIF viewer component
   - Pass study reference
   - Basic viewing tools
   - Measurement tools
   - Compare with prior studies

3. RadiologyReport
   SECTIONS:
   - Study information
   - Clinical indication
   - Technique
   - Findings (structured + free text)
   - Impression
   - Recommendations
   
   BEHAVIOR:
   - Create DiagnosticReport
   - Link to ImagingStudy
   - Notify ordering physician
```

### Task 3.9: Billing Module

```
ACTION: Create billing components
DIRECTORY: src/components/billing

CREATE_COMPONENTS:
1. BillingDashboard
   SECTIONS:
   - Pending Invoices
   - Today's Collections
   - Outstanding Balances
   - Insurance Claims Status
   
   STATS:
   - Revenue today/week/month
   - Collections vs billed
   - Insurance vs cash ratio

2. PatientBilling
   FEATURES:
   - Patient account summary
   - Encounter-wise charges
   - Generate invoice
   - Record payment
   - View payment history
   - Print receipt

3. ChargeCapture
   FEATURES:
   - Add service charges
   - Link to encounter
   - Apply price from catalog
   - Modify quantity
   - Add discounts
   
   BEHAVIOR:
   - Create ChargeItem resources

4. InvoiceGenerator
   FEATURES:
   - Select charges to invoice
   - Apply insurance coverage
   - Calculate patient responsibility
   - Generate invoice number
   - Print/email invoice
   
   BEHAVIOR:
   - Create Invoice resource
   - Link ChargeItems

5. PaymentCollection
   FEATURES:
   - Invoice selection
   - Payment amount
   - Payment method selection:
     - Cash
     - POS/Card
     - Bank Transfer
     - Paystack (online)
   - Reference number
   - Receipt generation
   
   BEHAVIOR:
   - Create PaymentReconciliation
   - Update Invoice status
   - Trigger Paystack if online
   - Generate receipt PDF

6. InsuranceClaims
   FEATURES:
   - Create claim from encounter
   - Attach supporting documents
   - Submit to NHIA/HMO
   - Track claim status
   - Record claim response
   
   BEHAVIOR:
   - Create Claim resource
   - Update ClaimResponse
```

### Task 3.10: Administration Module

```
ACTION: Create admin components
DIRECTORY: src/components/admin

CREATE_COMPONENTS:
1. AdminDashboard
   SECTIONS:
   - System Health
   - Today's Statistics
   - User Activity
   - Pending Approvals
   - Alerts

2. UserManagement
   FEATURES:
   - List all users
   - Create new user
   - Edit user details
   - Assign roles
   - Activate/deactivate
   - Reset password
   
   BEHAVIOR:
   - Create Practitioner resource
   - Create PractitionerRole
   - Assign AccessPolicy

3. RoleManagement
   FEATURES:
   - View defined roles
   - Create new roles
   - Edit permissions
   - Assign to users

4. DepartmentManagement
   FEATURES:
   - List departments
   - Create/edit departments
   - Assign staff
   - Assign locations
   - Set operating hours

5. LocationManagement
   FEATURES:
   - Hierarchical location view
   - Create/edit locations
   - Set location type
   - Manage bed inventory
   - Set operational status

6. ServiceCatalog
   FEATURES:
   - List all services
   - Add new services
   - Update pricing
   - Activate/deactivate
   - Category management

7. ReportsDashboard
   REPORTS:
   - Daily Census Report
   - Revenue Report
   - Department Statistics
   - Lab TAT Report
   - Pharmacy Stock Report
   - Appointment Analytics
   - Disease Statistics
   
   FEATURES:
   - Date range selection
   - Export to Excel/PDF
   - Schedule automated reports

8. AuditLog
   FEATURES:
   - View system audit trail
   - Filter by user
   - Filter by resource type
   - Filter by action type
   - Date range filtering
   - Export capability
```

---

## Phase 4: Medplum Bots

### Task 4.1: SMS Notification Bots

```
ACTION: Create Termii integration bots
DIRECTORY: src/bots

CREATE_BOTS:
1. welcome-sms.ts
   TRIGGER: Patient created
   ACTION: Send welcome SMS with MRN
   TEMPLATE: "Welcome to [Hospital]. Your MRN is [MRN]. Present this at every visit."

2. appointment-reminder.ts
   TRIGGER: Scheduled (24 hours before appointment)
   ACTION: Send appointment reminder
   TEMPLATE: "Reminder: You have an appointment at [Hospital] tomorrow at [Time] with Dr. [Name]."

3. appointment-confirmation.ts
   TRIGGER: Appointment created
   ACTION: Send confirmation SMS
   TEMPLATE: "Appointment confirmed for [Date] at [Time] with Dr. [Name] at [Hospital]."

4. lab-results-ready.ts
   TRIGGER: DiagnosticReport status = final
   ACTION: Notify patient results are ready
   TEMPLATE: "Your lab results are ready at [Hospital]. Please visit or contact us."

5. discharge-notification.ts
   TRIGGER: Encounter status = finished (inpatient)
   ACTION: Send discharge summary SMS
   TEMPLATE: "You have been discharged from [Hospital]. Follow-up on [Date]. Call [Number] for questions."
```

### Task 4.2: Payment Integration Bot

```
ACTION: Create Paystack integration bot
FILE: src/bots/paystack-payment.ts

FUNCTIONS:
1. generate-payment-link
   TRIGGER: Manual or Invoice created
   ACTION:
   - Create Paystack payment link
   - Include patient reference
   - Include invoice ID
   - Return payment URL

2. payment-webhook
   TRIGGER: Paystack webhook callback
   ACTION:
   - Verify webhook signature
   - Confirm payment status
   - Create PaymentReconciliation
   - Update Invoice status
   - Send receipt SMS
```

### Task 4.3: PDF Generation Bot

```
ACTION: Create PDF generation bot
FILE: src/bots/pdf-generator.ts

FUNCTIONS:
1. generate-receipt
   INPUT: PaymentReconciliation ID
   OUTPUT: PDF receipt with hospital letterhead

2. generate-discharge-summary
   INPUT: Encounter ID
   OUTPUT: PDF discharge summary

3. generate-lab-report
   INPUT: DiagnosticReport ID
   OUTPUT: PDF lab report with letterhead

4. generate-referral-letter
   INPUT: ServiceRequest ID (referral)
   OUTPUT: PDF referral letter
```

### Task 4.4: Critical Alert Bot

```
ACTION: Create critical value alert bot
FILE: src/bots/critical-alerts.ts

TRIGGER: Observation created with critical flag
ACTION:
- Identify ordering physician
- Send SMS alert
- Create Task for follow-up
- Log alert in AuditEvent
```

---

## Phase 5: Integrations

### Task 5.1: OHIF Viewer Integration

```
ACTION: Integrate OHIF DICOM viewer
STEPS:
1. Add OHIF packages to dependencies
2. Configure DICOMweb endpoint
3. Create viewer wrapper component
4. Handle study selection
5. Pass authentication headers
6. Configure viewing presets
```

### Task 5.2: Medplum Agent Configuration

```
ACTION: Configure on-premise agent for device integration
FILE: medplum-agent-config.json

CONFIGURE:
1. DICOM Configuration
   - AE Title
   - Port
   - Storage path
   - Medplum endpoint

2. HL7 Configuration (if applicable)
   - Port
   - Message types supported
   - Mapping rules

3. ASTM Configuration (if lab machines use ASTM)
   - Port
   - Device mapping
```

---

## Phase 6: Pages and Routing

### Task 6.1: Create Application Pages

```
ACTION: Create page components
DIRECTORY: src/pages

CREATE_PAGES:
1. LoginPage
2. DashboardPage (role-based redirect)
3. ReceptionDashboardPage
4. PatientRegistrationPage
5. AppointmentBookingPage
6. QueueDisplayPage
7. DoctorDashboardPage
8. PatientChartPage
9. ConsultationPage
10. EmergencyTriagePage
11. WardDashboardPage
12. AdmissionPage
13. LabDashboardPage
14. PharmacyDashboardPage
15. RadiologyWorklistPage
16. BillingDashboardPage
17. PatientBillingPage
18. AdminDashboardPage
19. UserManagementPage
20. ReportsPage
21. SettingsPage
```

### Task 6.2: Configure Routing

```
ACTION: Set up application routing
FILE: src/App.tsx

ROUTES:
PUBLIC:
- /login
- /queue-display (public queue screen)

PROTECTED (by role):
- / (dashboard - role-based)
- /reception/* (receptionist)
- /clinical/* (doctor, nurse)
- /emergency/* (emergency staff)
- /inpatient/* (ward staff)
- /laboratory/* (lab staff)
- /pharmacy/* (pharmacy staff)
- /radiology/* (radiology staff)
- /billing/* (billing staff)
- /admin/* (administrators)
- /patient/:id/* (patient chart - multiple roles)
```

---

## Phase 7: Testing and Validation

### Task 7.1: Test Data

```
ACTION: Create test data set
FILE: medplum/seeds/test-data.json

CREATE:
- 50 sample patients (varied demographics)
- 10 practitioners (different roles)
- Sample appointments
- Sample encounters
- Sample lab results
- Sample prescriptions
```

### Task 7.2: Workflow Testing Checklist

```
TEST_WORKFLOWS:
□ Patient registration (new patient)
□ Patient search (existing patient)
□ Appointment booking
□ Patient check-in
□ Queue management
□ Doctor consultation (full workflow)
□ Prescription to dispensing
□ Lab order to result
□ Imaging order to report
□ Patient admission
□ Patient discharge
□ Invoice generation
□ Payment collection (cash)
□ Payment collection (Paystack)
□ SMS notifications
□ PDF generation
□ Report generation
```

---

## Phase 8: Deployment

### Task 8.1: Production Configuration

```
ACTION: Configure for production deployment
FILES_TO_UPDATE:
- .env.production
- nginx.conf (if applicable)
- docker-compose.yml (if using Docker)

SETTINGS:
- Production Medplum server URL
- Production API keys
- SSL configuration
- CORS settings
```

### Task 8.2: Build and Deploy

```
ACTION: Build production application
COMMAND: npm run build

ACTION: Deploy to target environment
OPTIONS:
- Docker container
- Vercel/Netlify
- Traditional server
- AWS/Azure/GCP
```

---

## Implementation Notes for Agent

### Priority Order

If implementing incrementally, follow this priority:

1. **Critical Path (Week 1-2):**
    - Patient Registration
    - Patient Search
    - Basic Consultation
    - Vitals Entry

2. **Core Clinical (Week 3-4):**
    - Prescription Writing
    - Lab Ordering
    - Queue Management

3. **Support Modules (Week 5-6):**
    - Pharmacy Dispensing
    - Lab Results
    - Basic Billing

4. **Advanced Features (Week 7-8):**
    - Inpatient/Admission
    - Imaging Integration
    - SMS Notifications
    - Payment Integration

### FHIR Resource Reference

When creating components, use these FHIR resource mappings:

| Feature | Primary Resource | Related Resources |
|---------|-----------------|-------------------|
| Patient | Patient | RelatedPerson, Coverage |
| Appointment | Appointment | Schedule, Slot |
| Visit | Encounter | Location, Practitioner |
| Vitals | Observation | Encounter |
| Diagnosis | Condition | Encounter |
| Prescription | MedicationRequest | Medication, Encounter |
| Dispensing | MedicationDispense | MedicationRequest |
| Lab Order | ServiceRequest | Encounter |
| Lab Result | DiagnosticReport | Observation, ServiceRequest |
| Imaging | ImagingStudy | ServiceRequest, DiagnosticReport |
| Admission | Encounter (IMP) | Location |
| Invoice | Invoice | ChargeItem |
| Payment | PaymentReconciliation | Invoice |
| Staff | Practitioner | PractitionerRole, Organization |

### Error Handling

All components should implement:

- Loading states
- Error boundaries
- Offline detection
- Retry mechanisms
- User-friendly error messages

### Performance Considerations

- Implement pagination for lists
- Use subscriptions for real-time updates
- Cache frequently accessed data
- Lazy load modules
- Optimize bundle size

---

## Completion Criteria

The implementation is complete when:

```
□ All modules functional per specifications
□ All FHIR resources correctly created/updated
□ SMS notifications working (Termii)
□ Payments working (Paystack)
□ PDF generation working
□ Role-based access enforced
□ All workflows tested
□ Performance acceptable
□ Documentation complete
□ Staff training materials ready
```
## CRITICAL
1. Always use updated documentation
---

*End of Agent Instructions*
