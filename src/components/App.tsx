import { Container, List, NativeSelect, Paper, Stack, Text, TextInput, Title } from "@mantine/core";
import { useState } from "react";
import {
  currentEvaluationTime,
  formatPermissionBoundary,
  formatPermissionInterval,
  readEvaluationTime,
  usersForGroup,
  useSimulator,
} from "../app";
import type { AccessSource, Config, PermissionStatus } from "../app";
import { ConfigTransfer } from "./ConfigTransfer";
import { PermissionsPanel } from "./PermissionsPanel";

const statusLabels: Record<PermissionStatus, string> = {
  active: "действует",
  pending: "ещё не началось",
  expired: "истекло",
  revoked: "отозвано",
};

const describeSource = (
  source: AccessSource,
  config: Config,
  status?: PermissionStatus,
): string => {
  const permission = config.permissions.find(({ id }) => id === source.permissionId);
  const interval = permission ? formatPermissionInterval(permission) : "";
  let name = "Прямое разрешение";
  if (source.kind === "group") {
    const group = config.groups.find((candidate) => candidate.id === source.groupId);
    name = `Группа «${group?.name ?? source.groupId}»`;
  }
  const description = interval ? `${name} (${interval})` : name;
  if (!status) {
    return description;
  }
  const statusDescription = `${description} — ${statusLabels[status]}`;
  if (!permission?.revokedAt) {
    return statusDescription;
  }
  const revokeLabel = status === "revoked" ? "" : "отзыв с ";
  return `${statusDescription} (${revokeLabel}${formatPermissionBoundary(permission.revokedAt)})`;
};

export const App = () => {
  const {
    config,
    checkAccess,
    grantPermission,
    revokePermission,
    revokeTemporaryPermission,
    exportJson,
    importPreview,
    prepareImport,
    cancelImport,
    confirmImport,
  } = useSimulator();
  const [groupId, setGroupId] = useState("");
  const [userId, setUserId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [evaluationTime, setEvaluationTime] = useState(currentEvaluationTime);

  const availableGroupId = config.groups.some((group) => group.id === groupId) ? groupId : "";
  const availableUsers = usersForGroup(config.users, availableGroupId);
  const selectedUserId = availableUsers.some((user) => user.id === userId) ? userId : "";
  const selectedServiceId = config.services.some((service) => service.id === serviceId)
    ? serviceId
    : "";

  if (groupId !== availableGroupId) {
    setGroupId(availableGroupId);
  }
  if (userId !== selectedUserId) {
    setUserId(selectedUserId);
  }
  if (serviceId !== selectedServiceId) {
    setServiceId(selectedServiceId);
  }

  const hasSelection = selectedUserId !== "" && selectedServiceId !== "";
  const result =
    hasSelection && evaluationTime.at
      ? checkAccess(selectedUserId, selectedServiceId, evaluationTime.at)
      : null;
  let resultMessage = "Выберите сотрудника и сервис";
  if (result !== null) {
    resultMessage = result.granted ? "Доступ есть" : "Доступа нет";
  } else if (hasSelection) {
    resultMessage = "Укажите момент проверки";
  }

  return (
    <Container size="sm" py="xl">
      <Stack gap="md">
        <Title order={1}>Симулятор политик доступа</Title>
        <NativeSelect
          label="Группа"
          data-testid="group-filter"
          value={availableGroupId}
          onChange={(event) => setGroupId(event.currentTarget.value)}
          data={[
            { value: "", label: "Все группы" },
            ...config.groups.map((group) => ({ value: group.id, label: group.name })),
          ]}
        />
        <NativeSelect
          label="Сотрудник"
          data-testid="user-select"
          value={selectedUserId}
          onChange={(event) => setUserId(event.currentTarget.value)}
          data={[
            { value: "", label: "Не выбран" },
            ...availableUsers.map((user) => ({ value: user.id, label: user.name })),
          ]}
        />
        <NativeSelect
          label="Сервис"
          data-testid="service-select"
          value={selectedServiceId}
          onChange={(event) => setServiceId(event.currentTarget.value)}
          data={[
            { value: "", label: "Не выбран" },
            ...config.services.map((service) => ({ value: service.id, label: service.name })),
          ]}
        />
        <TextInput
          label="Момент проверки (местное время)"
          type="datetime-local"
          step={60}
          data-testid="evaluation-time"
          value={evaluationTime.value}
          onChange={(event) => setEvaluationTime(readEvaluationTime(event.currentTarget.value))}
          error={!!evaluationTime.value && !evaluationTime.at && "Некорректное местное время"}
        />
        <Paper withBorder p="md">
          <Text id="access-result" data-testid="access-result" fw={600}>
            {resultMessage}
          </Text>
          {result?.granted && (
            <List data-testid="access-sources" mt="sm">
              {result.sources.map((source) => (
                <List.Item key={source.permissionId}>{describeSource(source, config)}</List.Item>
              ))}
            </List>
          )}
          {hasSelection && (
            <Stack
              data-testid="access-explanation"
              aria-describedby={result === null ? "access-result" : undefined}
              mt={result ? "sm" : undefined}
              gap="xs"
            >
              {result &&
                (result.explanation.length === 0 ? (
                  <Text size="sm">Разрешений для этой пары нет</Text>
                ) : (
                  <>
                    <Title order={2} size="h5">
                      Объяснение доступа
                    </Title>
                    <List size="sm">
                      {result.explanation.map(({ source, status }) => (
                        <List.Item
                          key={source.permissionId}
                          data-testid={`explanation-item-${source.permissionId}`}
                          data-status={status}
                        >
                          {describeSource(source, config, status)}
                        </List.Item>
                      ))}
                    </List>
                  </>
                ))}
            </Stack>
          )}
        </Paper>
        <PermissionsPanel
          config={config}
          onGrant={grantPermission}
          onRemove={revokePermission}
          onRevoke={(id, time) => revokeTemporaryPermission(id, time, evaluationTime.at)}
        />
        <ConfigTransfer
          exportJson={exportJson}
          preview={importPreview}
          onPrepare={prepareImport}
          onCancel={cancelImport}
          onConfirm={confirmImport}
        />
      </Stack>
    </Container>
  );
};
