# Nigeria EMR / Medplum Provider - System Overview

The Nigeria EMR is a comprehensive healthcare information management system built on the **Medplum** FHIR platform. It is designed to handle the full lifecycle of patient care, from registration and clinical documentation to laboratory management, pharmacy dispensing, and financial operations.

## 1. System Architecture

The system follows a modern decoupled architecture, leveraging FHIR (Fast Healthcare Interoperability Resources) as its core data model.

### Technical Stack
- **Frontend**: Built with **React 19** and **Vite**, providing a fast and responsive single-page application (SPA).
- **UI Framework**: **Mantine UI (v8)** is used for a consistent, accessible, and professional design system.
- **Backend**: Powered by the **Medplum FHIR Server**, which provides the API, identity management, and data storage.
- **Business Logic**: Implemented via **Medplum Bots** for background tasks, integrations, and automated workflows.

### High-Level Architecture
```text
┌─────────────────────────────────────────────────────────────────┐
│                      Frontend (React 19 + Mantine)              │
│  ┌───────────┐  ┌────────────┐  ┌──────────┐  ┌──────────────┐  │
│  │ Reception │  │  Clinical  │  │  Admin   │  │ Lab/Pharmacy │  │
│  └─────┬─────┘  └─────┬──────┘  └────┬─────┘  └──────┬───────┘  │
└────────┼──────────────┼──────────────┼───────────────┼──────────┘
         │              │              │               │
         ▼              ▼              ▼               ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Medplum FHIR API (JSON/REST)                 │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                       Medplum FHIR Server                       │
│  ┌────────────┐      ┌─────────────┐      ┌─────────────────┐   │
│  │ FHIR Store │      │ Auth / RBAC │      │ Subscriptions   │   │
│  └─────┬──────┘      └─────────────┘      └────────┬────────┘   │
└────────┼───────────────────────────────────────────┼────────────┘
         │                                           │
         │             ┌─────────────────────────────▼────────────┐
         │             │           Medplum Bots (Node.js)         │
         │             └─────┬──────────────┬──────────────┬──────┘
         │                   │              │              │
         ▼                   ▼              ▼              ▼
┌────────────────┐   ┌──────────────┐  ┌────────────┐  ┌──────────┐
│  PACS / DICOM  │   │  Termii SMS  │  │  Credo Pay │  │ External │
└────────────────┘   └──────────────┘  └────────────┘  └──────────┘
```

### Key Integrations
- **Termii SMS**: High-reliability SMS gateway used for patient notifications, appointment reminders, and critical alerts.
- **Credo Payments**: Integrated payment processing for hospital bills, supporting local Nigerian payment methods.
- **OHIF DICOM Viewer**: Embedded radiology imaging viewer supporting web-based viewing of DICOM studies via DICOMweb.

---

## 2. Module Overview

### Reception & Patient Management
Manages the entry point of the patient into the facility.
- **Patient Registration**: Capture of demographics using Nigeria-specific address and phone formats.
- **Appointment Booking**: Scheduling visits with specific providers or departments.
- **Patient Check-in**: Verification of arrival and initiation of the clinical encounter.
- **Queue Management**: Real-time tracking of patient flow across different service points.

### Clinical Dashboard
The primary interface for healthcare providers (Doctors/Physicians).
- **Consultation Form**: Documentation of chief complaints, history of present illness, and physical exams.
- **Vitals Entry**: Recording and tracking of patient physiological parameters.
- **Orders Management**: Electronic ordering for Laboratory (ServiceRequest) and Radiology (ImagingStudy).
- **Prescription Builder**: Tools for creating medication orders with dosage instructions.

### Emergency & Triage
Specialized workflows for urgent care.
- **Triage**: Rapid assessment and categorization of patients by acuity (e.g., Red, Yellow, Green).
- **Emergency Queue**: High-priority worklist for emergency department staff.
- **Resuscitation Records**: Documentation of life-saving interventions.

### Inpatient Management
Covers the stay of patients admitted to the facility.
- **Bed Management**: Tracking occupancy and availability across different wards.
- **Nursing Station**: Interface for nurses to manage medications, vitals, and nursing notes.
- **Ward Dashboard**: Overview of all patients currently admitted in a specific unit.
- **Admission/Discharge**: Formal processes for admitting patients and preparing discharge summaries.

### Laboratory Information System (LIS)
Full lifecycle management of lab tests.
- **Sample Collection**: Logging of specimen acquisition with tracking.
- **Lab Worklist**: Task-based view for technicians to process pending tests.
- **Result Entry & Validation**: Structured data entry for test results with multi-level approval.
- **Lab History**: Historical view of patient results with export capabilities.

### Pharmacy
Management of medication dispensing and stock.
- **Prescription Queue**: Real-time list of pending prescriptions from clinical areas.
- **Dispensing**: Verification and logging of medication delivery to patients.
- **Drug Inventory**: Tracking of stock levels, expiration dates, and catalog management.

### Radiology
Imaging workflow and interpretation.
- **Radiology Worklist**: View of pending imaging studies (X-ray, Ultrasound, CT, etc.).
- **OHIF Integration**: Direct access to the DICOM viewer from the patient record.
- **Reporting**: Structured radiological reporting and findings documentation.

### Billing & Finance
Financial lifecycle of patient encounters.
- **Charge Capture**: Automatic and manual recording of services provided (ChargeItems).
- **Invoicing**: Generation of professional bills for patients or third-party payers.
- **Payments**: Collection of payments via cash or Credo integration.
- **Insurance Claims**: Generation and tracking of claims for HMOs and insurance providers.

### Administration
System configuration and oversight.
- **User & Role Management**: RBAC (Role-Based Access Control) for staff members.
- **Departments & Locations**: Definition of the physical and logical structure of the hospital.
- **Service Catalog**: Management of hospital services and their pricing.
- **Audit Logs & Reports**: System-wide activity tracking and operational performance dashboards.

---

## 3. User Roles

The system uses Role-Based Access Control (RBAC) to ensure staff members only access relevant data and features.

| Role | Primary Responsibilities |
| :--- | :--- |
| **Administrator** | Full system access, configuration, user management, and auditing. |
| **Doctor/Physician** | Clinical documentation, ordering tests, and prescribing medications. |
| **Nurse** | Vitals recording, triage, medication administration, and inpatient care. |
| **Receptionist** | Patient registration, scheduling, and check-in/out. |
| **Lab Technician** | Sample collection, processing tests, and entering results. |
| **Pharmacist** | Verifying prescriptions, dispensing medications, and inventory management. |
| **Radiologist** | Performing imaging studies and providing diagnostic reports. |
| **Billing Officer** | Invoicing, payment collection, and insurance claim management. |

---

## 4. FHIR Resources Used

The system maps all healthcare data to standard FHIR resources:

- **Foundational**: `Patient`, `Practitioner`, `PractitionerRole`, `Organization`, `Location`
- **Workflow**: `Encounter`, `Appointment`, `Schedule`, `Slot`, `Task`
- **Clinical**: `Observation` (vitals/results), `Condition` (diagnoses), `AllergyIntolerance`
- **Orders**: `ServiceRequest` (labs), `MedicationRequest` (prescriptions), `ImagingStudy`
- **Documentation**: `DiagnosticReport`, `DocumentReference`, `Communication`
- **Financial**: `ChargeItem`, `Invoice`, `Claim`, `PaymentReconciliation`
- **Medication**: `Medication`, `MedicationDispense`, `MedicationAdministration`

---

## 5. Key Configuration

### Environment Variables
The system is configured via environment variables (see `.env.example`). Key categories include:
- **Medplum Connection**: `VITE_MEDPLUM_BASE_URL`, `VITE_MEDPLUM_PROJECT_ID`
- **SMS (Termii)**: `VITE_TERMII_API_KEY`, `VITE_TERMII_SENDER_ID`
- **Payments (Credo)**: `VITE_CREDO_PUBLIC_KEY`, `VITE_CREDO_SECRET_KEY`
- **Imaging**: `VITE_OHIF_VIEWER_URL`, `VITE_DICOMWEB_URL`

### Access Control
Access is managed through Medplum **Access Policies**, which restrict resource access based on the user's role and department.

### Bots
Automated workflows (like SMS notifications) are handled by JavaScript bots hosted on the Medplum server, triggered by resource changes (Subscriptions).
