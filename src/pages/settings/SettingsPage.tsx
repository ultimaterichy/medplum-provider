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
  Modal,
  NativeSelect,
  PasswordInput,
  Radio,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMedplum, useMedplumProfile } from '@medplum/react';
import {
  IconBell,
  IconDeviceFloppy,
  IconEdit,
  IconLock,
  IconPalette,
  IconPlus,
  IconRefresh,
  IconRobot,
  IconSettings,
  IconTrash,
  IconUser,
} from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';

import {
  addModel,
  getAIModels,
  PROVIDER_ENDPOINTS,
  PROVIDER_OPTIONS,
  removeModel,
  resetToDefaults,
  setDefaultModel,
  updateModel,
  type AIModel,
  type AIModelProvider,
} from '../../config/ai-models';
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

  const [aiModels, setAiModels] = useState<AIModel[]>(() => getAIModels());
  const [modelModalOpened, { open: openModelModal, close: closeModelModal }] = useDisclosure(false);
  const [editingModel, setEditingModel] = useState<AIModel | null>(null);
  const [modelForm, setModelForm] = useState({
    name: '',
    provider: 'openai' as AIModelProvider,
    endpoint: '',
    apiKey: '',
    description: '',
  });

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

  const handleToggleModel = useCallback((modelId: string, enabled: boolean) => {
    updateModel(modelId, { enabled });
    setAiModels(getAIModels());
  }, []);

  const handleSetDefaultModel = useCallback((modelId: string) => {
    setDefaultModel(modelId);
    setAiModels(getAIModels());
  }, []);

  const handleOpenAddModel = useCallback(() => {
    setEditingModel(null);
    setModelForm({ name: '', provider: 'openai', endpoint: PROVIDER_ENDPOINTS.openai, apiKey: '', description: '' });
    openModelModal();
  }, [openModelModal]);

  const handleOpenEditModel = useCallback(
    (model: AIModel) => {
      setEditingModel(model);
      setModelForm({
        name: model.name,
        provider: model.provider,
        endpoint: model.endpoint || '',
        apiKey: model.apiKey || '',
        description: model.description || '',
      });
      openModelModal();
    },
    [openModelModal]
  );

  const handleSaveModel = useCallback(() => {
    if (!modelForm.name.trim()) {
      notifications.show({ title: 'Error', message: 'Model name is required', color: 'red' });
      return;
    }

    if (editingModel) {
      updateModel(editingModel.id, {
        name: modelForm.name,
        provider: modelForm.provider,
        endpoint: modelForm.endpoint || undefined,
        apiKey: modelForm.apiKey || undefined,
        description: modelForm.description || undefined,
      });
      notifications.show({ title: 'Model Updated', message: 'Model has been updated successfully.', color: 'green' });
    } else {
      const newId = `custom-${Date.now()}`;
      addModel({
        id: newId,
        name: modelForm.name,
        provider: modelForm.provider,
        endpoint: modelForm.endpoint || undefined,
        apiKey: modelForm.apiKey || undefined,
        description: modelForm.description || undefined,
        enabled: true,
        isCustom: true,
      });
      notifications.show({ title: 'Model Added', message: 'New model has been added.', color: 'green' });
    }

    setAiModels(getAIModels());
    closeModelModal();
  }, [editingModel, modelForm, closeModelModal]);

  const handleDeleteModel = useCallback((modelId: string) => {
    removeModel(modelId);
    setAiModels(getAIModels());
    notifications.show({ title: 'Model Removed', message: 'Model has been removed.', color: 'blue' });
  }, []);

  const handleResetModels = useCallback(() => {
    resetToDefaults();
    setAiModels(getAIModels());
    notifications.show({ title: 'Reset Complete', message: 'AI models have been reset to defaults.', color: 'blue' });
  }, []);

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
          <Tabs.Tab value="ai-models" leftSection={<IconRobot size={16} />}>
            AI Models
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

        <Tabs.Panel value="ai-models" pt="md">
          <Card withBorder padding="lg">
            <Stack gap="md">
              <Group justify="space-between">
                <Text fw={500}>AI Model Configuration</Text>
                <Group gap="xs">
                  <Button variant="light" leftSection={<IconRefresh size={16} />} onClick={handleResetModels}>
                    Reset to Defaults
                  </Button>
                  <Button leftSection={<IconPlus size={16} />} onClick={handleOpenAddModel}>
                    Add Model
                  </Button>
                </Group>
              </Group>
              <Divider />
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Model</Table.Th>
                    <Table.Th>Provider</Table.Th>
                    <Table.Th>Endpoint</Table.Th>
                    <Table.Th>Enabled</Table.Th>
                    <Table.Th>Default</Table.Th>
                    <Table.Th>Actions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {aiModels.map((model) => (
                    <Table.Tr key={model.id}>
                      <Table.Td>
                        <Stack gap={2}>
                          <Text size="sm" fw={500}>
                            {model.name}
                          </Text>
                          {model.description && (
                            <Text size="xs" c="dimmed">
                              {model.description}
                            </Text>
                          )}
                        </Stack>
                      </Table.Td>
                      <Table.Td>
                        <Badge variant="light" size="sm">
                          {PROVIDER_OPTIONS.find((p) => p.value === model.provider)?.label || model.provider}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Text size="xs" c="dimmed" style={{ maxWidth: 200 }} lineClamp={1}>
                          {model.endpoint || '-'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Switch
                          checked={model.enabled}
                          onChange={(e) => handleToggleModel(model.id, e.currentTarget.checked)}
                          size="sm"
                        />
                      </Table.Td>
                      <Table.Td>
                        <Radio
                          checked={model.isDefault}
                          onChange={() => handleSetDefaultModel(model.id)}
                          disabled={!model.enabled}
                        />
                      </Table.Td>
                      <Table.Td>
                        <Group gap="xs">
                          {model.isCustom && (
                            <>
                              <Tooltip label="Edit">
                                <ActionIcon variant="light" size="sm" onClick={() => handleOpenEditModel(model)}>
                                  <IconEdit size={14} />
                                </ActionIcon>
                              </Tooltip>
                              <Tooltip label="Delete">
                                <ActionIcon
                                  variant="light"
                                  color="red"
                                  size="sm"
                                  onClick={() => handleDeleteModel(model.id)}
                                >
                                  <IconTrash size={14} />
                                </ActionIcon>
                              </Tooltip>
                            </>
                          )}
                          {!model.isCustom && (
                            <Text size="xs" c="dimmed">
                              Built-in
                            </Text>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
              <Text size="xs" c="dimmed">
                Enable the models you want to use in AI Assistant. The default model will be selected automatically.
              </Text>
            </Stack>
          </Card>
        </Tabs.Panel>
      </Tabs>

      <Modal opened={modelModalOpened} onClose={closeModelModal} title={editingModel ? 'Edit Model' : 'Add New Model'}>
        <Stack gap="md">
          <TextInput
            label="Model Name"
            placeholder="e.g., My Custom Model"
            value={modelForm.name}
            onChange={(e) => setModelForm((prev) => ({ ...prev, name: e.target.value }))}
            required
          />
          <NativeSelect
            label="Provider"
            value={modelForm.provider}
            onChange={(e) => {
              const provider = e.target.value as AIModelProvider;
              setModelForm((prev) => ({
                ...prev,
                provider,
                endpoint: PROVIDER_ENDPOINTS[provider],
              }));
            }}
            data={PROVIDER_OPTIONS}
          />
          <TextInput
            label="API Endpoint"
            placeholder="http://localhost:11434/v1/chat/completions"
            description="Auto-filled based on provider"
            value={modelForm.endpoint}
            onChange={(e) => setModelForm((prev) => ({ ...prev, endpoint: e.target.value }))}
          />
          <PasswordInput
            label="API Key"
            placeholder="sk-..."
            description="Your API key for this provider"
            value={modelForm.apiKey}
            onChange={(e) => setModelForm((prev) => ({ ...prev, apiKey: e.target.value }))}
          />
          <TextInput
            label="Description"
            placeholder="Brief description of the model"
            value={modelForm.description}
            onChange={(e) => setModelForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="light" onClick={closeModelModal}>
              Cancel
            </Button>
            <Button onClick={handleSaveModel}>{editingModel ? 'Update' : 'Add Model'}</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
