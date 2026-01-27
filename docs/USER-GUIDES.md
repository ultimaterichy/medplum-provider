# Nigeria EMR - Staff Training & User Guide

Welcome to the Nigeria EMR (Electronic Medical Record) system. This guide provides step-by-step instructions for all hospital staff roles to ensure efficient patient care and hospital management.

---

## 1. Getting Started (All Users)

### Logging In
1. Open your web browser and navigate to the EMR URL.
2. Enter your **Username** (usually your professional email or assigned ID).
3. Enter your **Password**.
4. Click **Sign In**.

### Navigation Overview
- **Sidebar**: Access your primary dashboard, patient search, tasks, and messages.
- **Top Bar**: Search for patients quickly by name, MRN, or phone number. View notifications and your profile.
- **Dashboard**: Your personalized home screen based on your role (e.g., Doctor's Dashboard, Lab Worklist).

### Common Features
- **Patient Search**: Use the search bar at the top. You can search by **Name**, **MRN** (Medical Record Number), or **Phone Number** (e.g., 0803...).
- **Notifications**: Click the bell icon for alerts on new lab results, urgent tasks, or messages.
- **Tasks**: Check your "Tasks" tab for items assigned to you or your department.

---

## 2. Receptionist Guide

### Patient Registration
1. Click **Register Patient** from the dashboard.
2. **Personal Details**: Enter Name, Date of Birth, and Gender.
3. **Contact Information**: 
   - **Phone**: Enter the Nigerian mobile number (11 digits, starting with 0).
   - **Address**: Select the **State** and **LGA** (Local Government Area) from the dropdowns.
4. **Identifiers**: Enter the **NHIA Number** if the patient is under national insurance.
5. **Insurance**: Add Coverage details (NHIA, HMO, or Private). Select the provider and enter the policy number.
6. Click **Save** to generate a unique **MRN**.

### Appointment Booking
1. Search for the patient.
2. Click **Schedule Appointment**.
3. Select the **Department** (e.g., General Outpatient, Cardiology).
4. Select the **Practitioner** (Doctor).
5. Choose an available date and time.
6. Click **Confirm**.

### Patient Check-in & Queue Management
1. When a patient arrives, find them in the **Today's Appointments** list.
2. Click **Check In**.
3. Confirm their insurance status and contact details.
4. The patient will now appear in the **Triage Queue** for the nurses.

---

## 3. Nurse Guide

### Triage & Vitals Entry
1. Select a patient from the **Triage Queue**.
2. Click **Record Vitals**.
3. Enter measurements:
   - **BP**: Systolic and Diastolic.
   - **Temp**: Degrees Celsius.
   - **Pulse**: Beats per minute.
   - **Weight/Height**: To calculate BMI.
4. **SATS Triage Scale**: Assign a priority color based on the South African Triage Scale:
   - **Red (Resuscitation)**: Immediate care needed.
   - **Orange (Emergency)**: Very urgent, see within 10 mins.
   - **Yellow (Urgent)**: See within 60 mins.
   - **Green (Standard)**: Non-urgent.
   - **Blue (Non-urgent)**: Routine.
5. Click **Submit Triage**. The patient moves to the **Doctor's Queue**.

### Medication Administration
1. For inpatients, check the **Medication Administration Record (MAR)**.
2. Verify the 5 Rights: Right Patient, Right Drug, Right Dose, Right Route, Right Time.
3. Click **Administer** and record the time and any observations.

### Nursing Notes & Ward Rounds
1. Open the patient's chart.
2. Click **Nursing Note**.
3. Record shift updates, wound care, or general observations.

---

## 4. Doctor/Physician Guide

### Accessing Patient Charts
1. Your dashboard shows "My Queue" (Patients ready for consultation).
2. Click on a patient's name to open their **Chart**.
3. Review previous visits, vitals, allergies, and lab results.

### Starting Consultations
1. Click **Start Consultation** (this changes status to "In-Progress").
2. Use the **SOAP Note** format:
   - **Subjective**: Chief complaint, history of present illness.
   - **Objective**: Physical exam findings (vitals are pre-filled).
   - **Assessment**: Diagnosis (Search using ICD-10 codes).
   - **Plan**: Treatment steps, education.

### Orders & Prescriptions
- **Prescriptions**: Search for drugs by generic name. Specify dose (e.g., 500mg), frequency (e.g., TDS/thrice daily), and duration.
- **Lab/Imaging**: Click **Order Test**. Select the test (e.g., FBC, Chest X-Ray) and priority (Routine vs. STAT).
- **Referrals**: Create internal referrals to specialists or external facilities.

### Discharging Patients
1. Ensure all notes are finalized.
2. Create a **Discharge Summary**.
3. Provide follow-up instructions and schedule the next appointment if needed.
4. Click **Complete Visit**.

---

## 5. Lab Technician Guide

### Viewing & Processing Orders
1. Check the **Lab Worklist** for new requests.
2. Click **Collect Specimen** once the sample (blood, urine, etc.) is received.
3. Generate and attach the barcode/label.

### Entering Results
1. Once the test is performed, find the order in the **Processing** tab.
2. Enter the numerical or text values.
3. Flag any **Critical Values** (Abnormal results).
4. Click **Validate**. Note: Results often require a Senior Tech or Pathologist to "Verify" before the Doctor sees them.

---

## 6. Pharmacist Guide

### Prescription Queue & Verification
1. Review the **Pharmacy Queue**.
2. **Critical Gate**: Check the **Payment Status**. If the patient hasn't paid (for private/HMO patients), the system may flag "Payment Pending".
3. Verify the prescription for drug interactions or dosage errors.

### Dispensing Medications
1. Click **Prepare**.
2. Label the medication with clear instructions (e.g., "Take 2 tablets twice daily after meals").
3. Click **Dispense** once the patient collects the medicine. This updates the **Inventory**.

---

## 7. Radiologist Guide

### Radiology Worklist & Imaging
1. Monitor the **Radiology Worklist**.
2. Use the **OHIF Viewer** button to view uploaded DICOM images (X-rays, CT scans).
3. Click **Write Report** to document findings.
4. Mark **Urgent Findings** to immediately notify the requesting Doctor.

---

## 8. Billing Officer Guide

### Charge Capture & Invoicing
1. The system automatically creates **Charge Items** for consultations, labs, and drugs.
2. Review the daily charges for the patient.
3. Click **Generate Invoice**.

### Processing Payments
1. Select payment method: **Cash**, **POS (Card)**, or **Insurance**.
2. For **NHIA/HMO**: Ensure the authorization code is recorded.
3. Click **Finalize Payment** and print the receipt.

---

## 9. Administrator Guide

### User & Role Management
1. Navigate to **Admin Settings > Users**.
2. Create new accounts and assign **Roles** (Doctor, Nurse, etc.).
3. Reset passwords for staff members.

### System Configuration
- **Department Management**: Add new wards or clinics.
- **Service Catalog**: Update prices for tests and procedures.
- **Audit Logs**: Review system activity for security and compliance.

---

## 10. Quick Reference

### Triage Priority Codes (SATS)
| Color | Meaning | Target Time |
| :--- | :--- | :--- |
| **RED** | Resuscitation | Immediate |
| **ORANGE** | Emergency | < 10 Minutes |
| **YELLOW** | Urgent | < 30 Minutes |
| **GREEN** | Standard | < 60 Minutes |
| **BLUE** | Non-Urgent | < 120 Minutes |

### Status Meanings
- **Arrived**: Patient is checked in and waiting.
- **Triaged**: Vitals taken, waiting for Doctor.
- **In-Progress**: Currently with the Doctor.
- **Finished**: Visit complete, patient discharged.

### Support Contacts
- **IT Helpdesk**: Extension 123
- **Email**: support@hospital.gov.ng
- **Emergency**: Dial 999

---
*Generated for Nigeria EMR Staff Training. Version 1.0 (Jan 2026)*
