// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  NativeSelect,
  PasswordInput,
  Stack,
  Switch,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMedplum, useMedplumProfile } from '@medplum/react';
import {
  IconBell,
  IconDeviceFloppy,
  IconLock,
  IconPalette,
  IconRefresh,
  IconSettings,
  IconUser,
} from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

interface ProfileFormData {
  givenName: string;
  familyName: string;
  email: string;
  phone: string;
}

interface NotificationSettings {
  emailNotifications: boolean;
  smsNotifications: boolean;
  appointmentReminders: boolean;
  labResultAlerts: boolean;
  criticalAlerts: boolean;
  taskAssignments: boolean;
}

interface DisplaySettings {
  theme: string;
  language: string;
  dateFormat: string;
  timeFormat: string;
  defaultView: string;
}

export function SettingsPage(): JSX.Element {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const [activeTab, setActiveTab] = useState<string | null>('profile');
  const [saving, setSaving] = useState(false);

  const [profileData, setProfileData] = useState<ProfileFormData>({
    givenName: profile?.name?.[0]?.given?.[0] || '',
    familyName: profile?.name?.[0]?.family || '',
    email: profile?.telecom?.find((t) => t.system === 'email')?.value || '',
    phone: profile?.telecom?.find((t) => t.system === 'phone')?.value || '',
  });

  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>({
    emailNotifications: true,
    smsNotifications: true,
    appointmentReminders: true,
    labResultAlerts: true,
    criticalAlerts: true,
    taskAssignments: true,
  });

  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>({
    theme: 'light',
    language: 'en',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '24h',
    defaultView: 'dashboard',
  });

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handleProfileSave = useCallback(async () => {
    if (!profile) return;

    setSaving(true);
    try {
      const updatedProfile = {
        ...profile,
        name: [
          {
            ...profile.name?.[0],
            given: [profileData.givenName],
            family: profileData.familyName,
          },
        ],
        telecom: [
          { system: 'email' as const, value: profileData.email },
          { system: 'phone' as const, value: profileData.phone },
        ],
      };

      await medplum.updateResource(updatedProfile);
      notifications.show({
        title: 'Profile Updated',
        message: 'Your profile has been saved successfully.',
        color: 'green',
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [medplum, profile, profileData]);

  const handlePasswordChange = useCallback(async () => {
    setPasswordError(null);

    if (passwordData.newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordError('Passwords do not match');
      return;
    }

    setSaving(true);
    try {
      await medplum.post('auth/changepassword', {
        oldPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });

      notifications.show({
        title: 'Password Changed',
        message: 'Your password has been updated successfully.',
        color: 'green',
      });

      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [medplum, passwordData]);

  const handleNotificationSave = useCallback(() => {
    notifications.show({
      title: 'Preferences Saved',
      message: 'Your notification preferences have been updated.',
      color: 'green',
    });
  }, []);

  const handleDisplaySave = useCallback(() => {
    notifications.show({
      title: 'Display Settings Saved',
      message: 'Your display preferences have been updated.',
      color: 'green',
    });
  }, []);

  const handleProfileReset = useCallback(() => {
    setProfileData({
      givenName: profile?.name?.[0]?.given?.[0] || '',
      familyName: profile?.name?.[0]?.family || '',
      email: profile?.telecom?.find((t) => t.system === 'email')?.value || '',
      phone: profile?.telecom?.find((t) => t.system === 'phone')?.value || '',
    });
  }, [profile]);

  return (
    <Stack gap="lg" p="md">
      <Group justify="space-between">
        <Group gap="sm">
          <IconSettings size={28} />
          <Title order={2}>Settings</Title>
        </Group>
        <Badge size="lg" variant="light">
          {profile?.resourceType}: {profile?.id?.slice(0, 8)}
        </Badge>
      </Group>

      <Tabs value={activeTab} onChange={setActiveTab}>
        <Tabs.List>
          <Tabs.Tab value="profile" leftSection={<IconUser size={16} />}>
            Profile
          </Tabs.Tab>
          <Tabs.Tab value="notifications" leftSection={<IconBell size={16} />}>
            Notifications
          </Tabs.Tab>
          <Tabs.Tab value="display" leftSection={<IconPalette size={16} />}>
            Display
          </Tabs.Tab>
          <Tabs.Tab value="security" leftSection={<IconLock size={16} />}>
            Security
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="profile" pt="md">
          <Card withBorder padding="lg">
            <Stack gap="md">
              <Text fw={500}>Personal Information</Text>
              <Divider />
              <Grid>
                <Grid.Col span={6}>
                  <TextInput
                    label="First Name"
                    placeholder="Enter first name"
                    value={profileData.givenName}
                    onChange={(e) => setProfileData((prev) => ({ ...prev, givenName: e.target.value }))}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <TextInput
                    label="Last Name"
                    placeholder="Enter last name"
                    value={profileData.familyName}
                    onChange={(e) => setProfileData((prev) => ({ ...prev, familyName: e.target.value }))}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <TextInput
                    label="Email"
                    type="email"
                    placeholder="Enter email address"
                    value={profileData.email}
                    onChange={(e) => setProfileData((prev) => ({ ...prev, email: e.target.value }))}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <TextInput
                    label="Phone"
                    placeholder="Enter phone number"
                    value={profileData.phone}
                    onChange={(e) => setProfileData((prev) => ({ ...prev, phone: e.target.value }))}
                  />
                </Grid.Col>
              </Grid>
              <Group justify="flex-end" mt="md">
                <ActionIcon variant="light" onClick={handleProfileReset}>
                  <IconRefresh size={18} />
                </ActionIcon>
                <Button leftSection={<IconDeviceFloppy size={18} />} onClick={handleProfileSave} loading={saving}>
                  Save Changes
                </Button>
              </Group>
            </Stack>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="notifications" pt="md">
          <Card withBorder padding="lg">
            <Stack gap="md">
              <Text fw={500}>Notification Preferences</Text>
              <Divider />
              <Stack gap="sm">
                <Switch
                  label="Email Notifications"
                  description="Receive notifications via email"
                  checked={notificationSettings.emailNotifications}
                  onChange={(e) =>
                    setNotificationSettings((prev) => ({ ...prev, emailNotifications: e.target.checked }))
                  }
                />
                <Switch
                  label="SMS Notifications"
                  description="Receive notifications via SMS"
                  checked={notificationSettings.smsNotifications}
                  onChange={(e) =>
                    setNotificationSettings((prev) => ({ ...prev, smsNotifications: e.target.checked }))
                  }
                />
                <Divider my="sm" />
                <Text size="sm" fw={500} c="dimmed">
                  Alert Types
                </Text>
                <Switch
                  label="Appointment Reminders"
                  description="Get reminded about upcoming appointments"
                  checked={notificationSettings.appointmentReminders}
                  onChange={(e) =>
                    setNotificationSettings((prev) => ({ ...prev, appointmentReminders: e.target.checked }))
                  }
                />
                <Switch
                  label="Lab Result Alerts"
                  description="Notify when lab results are ready"
                  checked={notificationSettings.labResultAlerts}
                  onChange={(e) =>
                    setNotificationSettings((prev) => ({ ...prev, labResultAlerts: e.target.checked }))
                  }
                />
                <Switch
                  label="Critical Value Alerts"
                  description="Immediate alerts for critical lab values"
                  checked={notificationSettings.criticalAlerts}
                  onChange={(e) =>
                    setNotificationSettings((prev) => ({ ...prev, criticalAlerts: e.target.checked }))
                  }
                />
                <Switch
                  label="Task Assignments"
                  description="Notify when tasks are assigned to you"
                  checked={notificationSettings.taskAssignments}
                  onChange={(e) =>
                    setNotificationSettings((prev) => ({ ...prev, taskAssignments: e.target.checked }))
                  }
                />
              </Stack>
              <Group justify="flex-end" mt="md">
                <Button leftSection={<IconDeviceFloppy size={18} />} onClick={handleNotificationSave}>
                  Save Preferences
                </Button>
              </Group>
            </Stack>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="display" pt="md">
          <Card withBorder padding="lg">
            <Stack gap="md">
              <Text fw={500}>Display Settings</Text>
              <Divider />
              <Grid>
                <Grid.Col span={6}>
                  <NativeSelect
                    label="Theme"
                    value={displaySettings.theme}
                    onChange={(e) => setDisplaySettings((prev) => ({ ...prev, theme: e.target.value }))}
                    data={[
                      { value: 'light', label: 'Light' },
                      { value: 'dark', label: 'Dark' },
                      { value: 'system', label: 'System Default' },
                    ]}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <NativeSelect
                    label="Language"
                    value={displaySettings.language}
                    onChange={(e) => setDisplaySettings((prev) => ({ ...prev, language: e.target.value }))}
                    data={[
                      { value: 'en', label: 'English' },
                      { value: 'fr', label: 'French' },
                      { value: 'ha', label: 'Hausa' },
                      { value: 'ig', label: 'Igbo' },
                      { value: 'yo', label: 'Yoruba' },
                    ]}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <NativeSelect
                    label="Date Format"
                    value={displaySettings.dateFormat}
                    onChange={(e) => setDisplaySettings((prev) => ({ ...prev, dateFormat: e.target.value }))}
                    data={[
                      { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
                      { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY' },
                      { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD' },
                    ]}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <NativeSelect
                    label="Time Format"
                    value={displaySettings.timeFormat}
                    onChange={(e) => setDisplaySettings((prev) => ({ ...prev, timeFormat: e.target.value }))}
                    data={[
                      { value: '24h', label: '24-hour' },
                      { value: '12h', label: '12-hour (AM/PM)' },
                    ]}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <NativeSelect
                    label="Default View"
                    value={displaySettings.defaultView}
                    onChange={(e) => setDisplaySettings((prev) => ({ ...prev, defaultView: e.target.value }))}
                    data={[
                      { value: 'dashboard', label: 'Clinical Dashboard' },
                      { value: 'patients', label: 'Patient List' },
                      { value: 'schedule', label: 'Schedule' },
                      { value: 'tasks', label: 'Tasks' },
                    ]}
                  />
                </Grid.Col>
              </Grid>
              <Group justify="flex-end" mt="md">
                <Button leftSection={<IconDeviceFloppy size={18} />} onClick={handleDisplaySave}>
                  Save Settings
                </Button>
              </Group>
            </Stack>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="security" pt="md">
          <Card withBorder padding="lg">
            <Stack gap="md">
              <Text fw={500}>Change Password</Text>
              <Divider />
              <Grid>
                <Grid.Col span={12}>
                  <PasswordInput
                    label="Current Password"
                    placeholder="Enter current password"
                    value={passwordData.currentPassword}
                    onChange={(e) => setPasswordData((prev) => ({ ...prev, currentPassword: e.target.value }))}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <PasswordInput
                    label="New Password"
                    placeholder="Enter new password"
                    value={passwordData.newPassword}
                    onChange={(e) => setPasswordData((prev) => ({ ...prev, newPassword: e.target.value }))}
                    error={passwordError && passwordError.includes('8 characters') ? passwordError : undefined}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <PasswordInput
                    label="Confirm New Password"
                    placeholder="Confirm new password"
                    value={passwordData.confirmPassword}
                    onChange={(e) => setPasswordData((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    error={passwordError && passwordError.includes('match') ? passwordError : undefined}
                  />
                </Grid.Col>
              </Grid>
              <Text size="xs" c="dimmed">
                Password must be at least 8 characters long.
              </Text>
              <Group justify="flex-end" mt="md">
                <Button leftSection={<IconLock size={18} />} onClick={handlePasswordChange} loading={saving}>
                  Change Password
                </Button>
              </Group>
            </Stack>
          </Card>

          <Card withBorder padding="lg" mt="md">
            <Stack gap="md">
              <Text fw={500}>Session Information</Text>
              <Divider />
              <Grid>
                <Grid.Col span={6}>
                  <Text size="sm" c="dimmed">
                    Last Login
                  </Text>
                  <Text size="sm">{new Date().toLocaleString('en-NG')}</Text>
                </Grid.Col>
                <Grid.Col span={6}>
                  <Text size="sm" c="dimmed">
                    Session Expires
                  </Text>
                  <Text size="sm">In 24 hours</Text>
                </Grid.Col>
              </Grid>
              <Group justify="flex-end">
                <Button variant="light" color="red" onClick={() => medplum.signOut()}>
                  Sign Out
                </Button>
              </Group>
            </Stack>
          </Card>
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
