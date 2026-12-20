import { Container, List, NativeSelect, Paper, Stack, Text, TextInput, Title } from "@mantine/core";
import { useState } from "react";
import {
  currentEvaluationTime,
  formatPermissionInterval,
  readEvaluationTime,
  usersForGroup,
  useSimulator,
} from "../app";
import type { AccessSource, Config } from "../app";
import { ConfigTransfer } from "./ConfigTransfer";
import { PermissionsPanel } from "./PermissionsPanel";

const describeSource = (source: AccessSource, config: Config): string => {
  const permission = config.permissions.find(({ id }) => id === source.permissionId);
  const interval = permission ? formatPermissionInterval(permission) : "";
  let name = "Прямое разрешение";
  if (source.kind === "group") {
    const group = config.groups.find((candidate) => candidate.id === source.groupId);
    name = `Группа «${group?.name ?? source.groupId}»`;
  }
  return interval ? `${name} (${interval})` : name;
};

export const App = () => {
  const {
    config,
    checkAccess,
    grantPermission,
    revokePermission,
    revokeTemporaryPermission,
    exportJson,
    importJson,
  } = useSimulator();
  const [groupId, setGroupId] = useState("");
  const [userId, setUserId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [evaluationTime, setEvaluationTime] = useState(currentEvaluationTime);

  const availableGroupId = config.groups.some((group) => group.id === groupId) ? groupId : "";
  const availableUsers = usersForGroup(config.users, availableGroupId);
  const selectedUserId =
    groupId && userId && !availableUsers.some((user) => user.id === userId) ? "" : userId;

  if (groupId !== availableGroupId) {
    setGroupId(availableGroupId);
  }
  if (userId !== selectedUserId) {
    setUserId(selectedUserId);
  }

  const result =
    selectedUserId && serviceId && evaluationTime.at
      ? checkAccess(selectedUserId, serviceId, evaluationTime.at)
      : null;
  let resultMessage = "Выберите сотрудника и сервис";
  if (result !== null) {
    resultMessage = result.granted ? "Доступ есть" : "Доступа нет";
  } else if (selectedUserId && serviceId) {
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
          value={serviceId}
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
          <Text data-testid="access-result" fw={600}>
            {resultMessage}
          </Text>
          {result?.granted && (
            <List data-testid="access-sources" mt="sm">
              {result.sources.map((source) => (
                <List.Item key={source.permissionId}>{describeSource(source, config)}</List.Item>
              ))}
            </List>
          )}
        </Paper>
        <PermissionsPanel
          config={config}
          onGrant={grantPermission}
          onRemove={revokePermission}
          onRevoke={(id, time) => revokeTemporaryPermission(id, time, evaluationTime.at)}
        />
        <ConfigTransfer exportJson={exportJson} onImport={importJson} />
      </Stack>
    </Container>
  );
};
