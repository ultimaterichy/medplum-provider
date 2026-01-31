// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import type { ProfileResource } from '@medplum/core';
import { getReferenceString } from '@medplum/core';
import {
  AppShell,
  Loading,
  Logo,
  NotificationIcon,
  useMedplum,
  useMedplumNavigate,
  useMedplumProfile,
} from '@medplum/react';
import {
  IconBuildingHospital,
  IconCalendarMonth,
  IconClipboardCheck,
  IconCurrencyNaira,
  IconFlask,
  IconMail,
  IconPencil,
  IconPill,
  IconPuzzle,
  IconRadar2,
  IconSettings,
  IconUserCog,
  IconStethoscope,
  IconTransformPoint,
  IconUrgent,
  IconUser,
  IconUserPlus,
  IconVaccine,
  IconVideo,
} from '@tabler/icons-react';
import type { JSX } from 'react';
import { Suspense } from 'react';
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { RoleGuard } from './components/common/RoleGuard';
import { DoseSpotIcon } from './components/DoseSpotIcon';
import { TaskDetailsModal } from './components/tasks/TaskDetailsModal';
import { hasDoseSpotIdentifier } from './components/utils';
import './index.css';
import { EncounterChartPage } from './pages/encounter/EncounterChartPage';
import { EncounterModal } from './pages/encounter/EncounterModal';
import { DoseSpotFavoritesPage } from './pages/integrations/DoseSpotFavoritesPage';
import { IntegrationsPage } from './pages/integrations/IntegrationsPage';
import { MessagesPage } from './pages/messages/MessagesPage';
import { CommunicationTab } from './pages/patient/CommunicationTab';
import { DoseSpotTab } from './pages/patient/DoseSpotTab';
import { EditTab } from './pages/patient/EditTab';
import { ExportTab } from './pages/patient/ExportTab';
import { ImmunizationsTab } from './pages/patient/ImmunizationsTab';

import { LabsPage } from './pages/patient/LabsPage';
import { PatientPage } from './pages/patient/PatientPage';
import { PatientSearchPage } from './pages/patient/PatientSearchPage';
import { TasksTab } from './pages/patient/TasksTab';
import { TimelineTab } from './pages/patient/TimelineTab';
import { ResourceCreatePage } from './pages/resource/ResourceCreatePage';
import { ResourceDetailPage } from './pages/resource/ResourceDetailPage';
import { ResourceEditPage } from './pages/resource/ResourceEditPage';
import { ResourceHistoryPage } from './pages/resource/ResourceHistoryPage';
import { ResourcePage } from './pages/resource/ResourcePage';
import { SchedulePage } from './pages/schedule/SchedulePage';
import { SearchPage } from './pages/SearchPage';
import { SignInPage } from './pages/SignInPage';
import { SpacesPage } from './pages/spaces/SpacesPage';
import { DoctorDashboard } from './components/clinical/DoctorDashboard';
import { AdminPage } from './pages/admin/AdminPage';
import { EmergencyPage } from './pages/emergency/EmergencyPage';
import { InpatientPage } from './pages/inpatient/InpatientPage';
import { LaboratoryPage } from './pages/laboratory/LaboratoryPage';
import { PharmacyPage } from './pages/pharmacy/PharmacyPage';
import { RadiologyPage } from './pages/radiology/RadiologyPage';
import { ReceptionPage } from './pages/reception/ReceptionPage';
import { TasksPage } from './pages/tasks/TasksPage';
import { BillingPage } from './pages/billing/BillingPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { TelemedicinePage } from './pages/telemedicine/TelemedicinePage';
import { VideoCallPage } from './pages/telemedicine/VideoCallPage';
import { ImmunizationPage } from './pages/immunization/ImmunizationPage';
import { DevRoleSwitcher } from './components/dev/DevRoleSwitcher';
import { useUserRole } from './hooks/useUserRole';

export function App(): JSX.Element | null {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const navigate = useMedplumNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { role, isDevOverride, setDevRole } = useUserRole();

  if (medplum.isLoading()) {
    return null;
  }

  const membership = medplum.getProjectMembership();
  const hasDoseSpot = hasDoseSpotIdentifier(membership);

  return (
    <AppShell
      logo={<Logo size={24} />}
      pathname={location.pathname}
      searchParams={searchParams}
      menus={
        profile
          ? [
              {
                links: [
                  { icon: <IconPuzzle />, label: 'Spaces', href: '/Spaces/Communication' },
                  {
                    icon: <IconUser />,
                    label: 'Patients',
                    href: '/Patient?_count=20&_fields=name,email,gender&_sort=-_lastUpdated',
                  },
                  { icon: <IconCalendarMonth />, label: 'Schedule', href: '/schedule' },
                  {
                    icon: (
                      <NotificationIcon
                        resourceType="Communication"
                        countCriteria={`recipient=${getReferenceString(profile)}&status:not=completed&_summary=count`}
                        subscriptionCriteria={`Communication?recipient=${getReferenceString(profile)}`}
                        iconComponent={<IconMail />}
                      />
                    ),
                    label: 'Messages',
                    href: `/Communication?recipient=${getReferenceString(profile)}&status:not=completed&_fields=sender,recipient,subject,status,_lastUpdated`,
                  },
                  {
                    icon: (
                      <NotificationIcon
                        resourceType="Task"
                        countCriteria={`owner=${getReferenceString(profile)}&status:not=completed&_summary=count`}
                        subscriptionCriteria={`Task?owner=${getReferenceString(profile)}`}
                        iconComponent={<IconClipboardCheck />}
                      />
                    ),
                    label: 'Tasks',
                    href: `/Task?owner=${getReferenceString(profile)}&status:not=completed&_fields=sender,recipient,subject,status,_lastUpdated`,
                  },
                  { icon: <IconStethoscope />, label: 'Dashboard', href: '/dashboard' },
                  { icon: <IconBuildingHospital />, label: 'Inpatient', href: '/inpatient' },
                  { icon: <IconUserPlus />, label: 'Reception', href: '/reception' },
                  { icon: <IconUrgent />, label: 'Emergency', href: '/emergency' },
                  { icon: <IconFlask />, label: 'Laboratory', href: '/laboratory' },
                  { icon: <IconPill />, label: 'Pharmacy', href: '/pharmacy' },
                  { icon: <IconRadar2 />, label: 'Radiology', href: '/radiology' },
                  { icon: <IconCurrencyNaira />, label: 'Billing', href: '/billing' },
                  { icon: <IconVideo />, label: 'Telemedicine', href: '/telemedicine' },
                  { icon: <IconVaccine />, label: 'Immunization', href: '/immunization' },
                  { icon: <IconSettings />, label: 'Admin', href: '/admin' },
                ],
              },
              {
                title: 'Quick Links',
                links: [
                  { icon: <IconPencil />, label: 'New Patient', href: '/Patient/new' },
                  { icon: <IconTransformPoint />, label: 'Integrations', href: '/integrations' },
                  { icon: <IconUserCog />, label: 'Settings', href: '/settings' },
                  ...(hasDoseSpot
                    ? [{ icon: <DoseSpotIcon />, label: 'DoseSpot', href: '/integrations/dosespot' }]
                    : []),
                ],
              },
            ]
          : undefined
      }
      resourceTypeSearchDisabled={true}
      notifications={
        profile && (
          <>
            <NotificationIcon
              label="Tasks"
              resourceType="Task"
              countCriteria={`owner=${getReferenceString(profile as ProfileResource)}&status:not=completed&_summary=count`}
              subscriptionCriteria={`Task?owner=${getReferenceString(profile as ProfileResource)}`}
              iconComponent={<IconClipboardCheck />}
              onClick={() =>
                navigate(
                  `/Task?owner=${getReferenceString(profile as ProfileResource)}&status:not=completed&_fields=subject,code,description,status,_lastUpdated`
                )
              }
            />
            {hasDoseSpot && <DoseSpotIcon />}
          </>
        )
      }
    >
      <Suspense fallback={<Loading />}>
        <Routes>
          {profile ? (
            <>
              <Route path="/Spaces/Communication" element={<SpacesPage />}>
                <Route index element={<SpacesPage />} />
                <Route path=":topicId" element={<SpacesPage />} />
              </Route>
              <Route
                path="/"
                element={<Navigate to="/Patient?_count=20&_fields=name,email,gender&_sort=-_lastUpdated" replace />}
              />
              <Route path="/Patient/new" element={<ResourceCreatePage />} />
              <Route path="/Patient/:patientId" element={<PatientPage />}>
                <Route path="Encounter/new" element={<EncounterModal />} />
                <Route path="Encounter/:encounterId" element={<EncounterChartPage />}>
                  <Route path="Task/:taskId" element={<TaskDetailsModal />} />
                </Route>
                <Route path="edit" element={<EditTab />} />
                <Route path="Communication" element={<CommunicationTab />} />
                <Route path="Communication/:messageId" element={<CommunicationTab />} />
                <Route path="Task" element={<TasksTab />} />
                <Route path="Task/:taskId" element={<TasksTab />} />
                {hasDoseSpot && <Route path="dosespot" element={<DoseSpotTab />} />}
                <Route path="immunizations" element={<ImmunizationsTab />} />
                <Route path="timeline" element={<TimelineTab />} />
                <Route path="export" element={<ExportTab />} />
                <Route path="ServiceRequest" element={<LabsPage />} />
                <Route path="ServiceRequest/:serviceRequestId" element={<LabsPage />} />
                <Route path=":resourceType" element={<PatientSearchPage />} />
                <Route path=":resourceType/new" element={<ResourceCreatePage />} />
                <Route path=":resourceType/:id" element={<ResourcePage />}>
                  <Route path="" element={<ResourceDetailPage />} />
                  <Route path="edit" element={<ResourceEditPage />} />
                  <Route path="history" element={<ResourceHistoryPage />} />
                </Route>
                <Route path="" element={<TimelineTab />} />
              </Route>
              <Route path="/Communication" element={<MessagesPage />}>
                <Route index element={<MessagesPage />} />
                <Route path=":messageId" element={<MessagesPage />} />
              </Route>
              <Route path="Task" element={<TasksPage />} />
              <Route path="Task/:taskId" element={<TasksPage />} />
              <Route path="Encounter/:encounterId/chart" element={<EncounterChartPage />}>
                <Route path="Task/:taskId" element={<TaskDetailsModal />} />
              </Route>
              <Route path="/onboarding" element={<Navigate to="/Patient/new" replace />} />
              <Route path="/schedule" element={<SchedulePage />} />
              <Route path="/signin" element={<SignInPage />} />
              <Route path="/dosespot" element={<DoseSpotTab />} />
              <Route path="/integrations" element={<IntegrationsPage />} />
              <Route path="/dashboard" element={<RoleGuard allowedRoles={['doctor', 'nurse']}><DoctorDashboard /></RoleGuard>} />
              <Route path="/inpatient" element={<RoleGuard allowedRoles={['doctor', 'nurse']}><InpatientPage /></RoleGuard>} />
              <Route path="/reception" element={<RoleGuard allowedRoles={['receptionist']}><ReceptionPage /></RoleGuard>} />
              <Route path="/emergency" element={<RoleGuard allowedRoles={['doctor', 'nurse']}><EmergencyPage /></RoleGuard>} />
              <Route path="/laboratory" element={<RoleGuard allowedRoles={['lab_technician']}><LaboratoryPage /></RoleGuard>} />
              <Route path="/pharmacy" element={<RoleGuard allowedRoles={['pharmacist']}><PharmacyPage /></RoleGuard>} />
              <Route path="/radiology" element={<RoleGuard allowedRoles={['radiologist']}><RadiologyPage /></RoleGuard>} />
              <Route path="/billing" element={<RoleGuard allowedRoles={['billing_officer']}><BillingPage /></RoleGuard>} />
              <Route path="/admin" element={<RoleGuard allowedRoles={['administrator']}><AdminPage /></RoleGuard>} />
              <Route path="/telemedicine" element={<RoleGuard allowedRoles={['doctor', 'nurse']}><TelemedicinePage /></RoleGuard>} />
              <Route path="/telemedicine/call/:appointmentId" element={<RoleGuard allowedRoles={['doctor', 'nurse']}><VideoCallPage /></RoleGuard>} />
              <Route path="/immunization" element={<RoleGuard allowedRoles={['doctor', 'nurse']}><ImmunizationPage /></RoleGuard>} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/:resourceType" element={<SearchPage />} />
              <Route path="/:resourceType/new" element={<ResourceCreatePage />} />
              <Route path="/:resourceType/:id" element={<ResourcePage />}>
                <Route path="" element={<ResourceDetailPage />} />
                <Route path="edit" element={<ResourceEditPage />} />
                <Route path="history" element={<ResourceHistoryPage />} />
              </Route>
              {hasDoseSpot && <Route path="/integrations/dosespot" element={<DoseSpotFavoritesPage />} />}
            </>
          ) : (
            <>
              <Route path="/signin" element={<SignInPage />} />
              <Route path="*" element={<Navigate to="/signin" replace />} />
            </>
          )}
        </Routes>
      </Suspense>
      {profile && !import.meta.env.PROD && (
        <DevRoleSwitcher currentRole={role} onRoleChange={setDevRole} isOverridden={isDevOverride} />
      )}
    </AppShell>
  );
}
