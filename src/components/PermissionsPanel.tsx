import { Button, Group, NativeSelect, Paper, Stack, Text, TextInput, Title } from "@mantine/core";
import { useRef, useState } from "react";
import { formatPermissionBoundary, formatPermissionInterval, readPermissionInterval } from "../app";
import type {
  Config,
  GrantResult,
  Permission,
  PermissionInterval,
  RevokeResult,
  Subject,
} from "../app";

type Props = {
  config: Config;
  onGrant: (subject: Subject, serviceId: string, interval?: PermissionInterval) => GrantResult;
  onRemove: (permissionId: string) => void;
  onRevoke: (permissionId: string, localTime: string) => RevokeResult;
};

const subjectName = (subject: Subject, config: Config): string => {
  if (subject.type === "user") {
    return config.users.find(({ id }) => id === subject.id)?.name ?? subject.id;
  }
  const name = config.groups.find(({ id }) => id === subject.id)?.name ?? subject.id;
  return `Группа «${name}»`;
};

const describePermission = (permission: Permission, config: Config): string => {
  const service = config.services.find(({ id }) => id === permission.serviceId);
  const name = `${subjectName(permission.subject, config)}: ${service?.name ?? permission.serviceId}`;
  const interval = formatPermissionInterval(permission);
  return interval ? `${name} (${interval})` : name;
};

const toSubject = (value: string): Subject | null => {
  const [type, id] = value.split(":");
  return (type === "user" || type === "group") && id ? { type, id } : null;
};

export const PermissionsPanel = ({ config, onGrant, onRemove, onRevoke }: Props) => {
  const [subjectValue, setSubjectValue] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const revokeTime = useRef<HTMLInputElement>(null);

  const subject = toSubject(subjectValue);
  const input = readPermissionInterval(startsAt, expiresAt);
  const feedback = message ?? (input.ok ? undefined : { text: input.error, error: true });

  const grant = () => {
    if (!subject || !serviceId || !input.ok) {
      return;
    }
    setMessage({
      text:
        onGrant(subject, serviceId, input.interval) === "exists"
          ? "Это разрешение уже выдано"
          : "Разрешение выдано",
    });
  };

  const revoke = (id: string) => {
    const field = revokeTime.current;
    if (!field?.validity.valid) {
      setMessage({
        text: "Заполните дату и время отзыва полностью или очистите поле",
        error: true,
      });
      return;
    }
    const result = onRevoke(id, field.value);
    setMessage(result.ok ? { text: "Разрешение отозвано" } : { text: result.error, error: true });
  };

  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <Title order={2} size="h3">
          Разрешения
        </Title>
        <TextInput
          ref={revokeTime}
          label="Момент отзыва (местное время)"
          description="Если поле пусто, используется момент проверки."
          type="datetime-local"
          step={60}
          data-testid="permission-revoked-at"
        />
        {config.permissions.map((permission) => (
          <Group
            key={permission.id}
            justify="space-between"
            data-testid={`permission-item-${permission.id}`}
          >
            <Stack gap={0}>
              <Text>{describePermission(permission, config)}</Text>
              {permission.revokedAt && (
                <Text size="sm">Отозвано с {formatPermissionBoundary(permission.revokedAt)}</Text>
              )}
            </Stack>
            <Group gap="xs">
              {permission.startsAt &&
                permission.expiresAt &&
                permission.revokedAt === undefined && (
                  <Button
                    type="button"
                    variant="light"
                    size="xs"
                    data-testid={`permission-revoke-${permission.id}`}
                    onClick={() => revoke(permission.id)}
                  >
                    Отозвать
                  </Button>
                )}
              <Button
                type="button"
                variant="default"
                size="xs"
                data-testid={`permission-remove-${permission.id}`}
                onClick={() => onRemove(permission.id)}
              >
                Удалить
              </Button>
            </Group>
          </Group>
        ))}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            grant();
          }}
          onInvalid={() =>
            setMessage({ text: "Заполните дату и время полностью или очистите поле", error: true })
          }
          onInput={() => setMessage(undefined)}
        >
          <Group align="flex-end">
            <NativeSelect
              label="Кому выдать"
              data-testid="permission-subject-select"
              value={subjectValue}
              onChange={(event) => setSubjectValue(event.currentTarget.value)}
              data={[
                { value: "", label: "Не выбрано" },
                ...config.users.map((user) => ({ value: `user:${user.id}`, label: user.name })),
                ...config.groups.map((group) => ({
                  value: `group:${group.id}`,
                  label: `Группа «${group.name}»`,
                })),
              ]}
            />
            <NativeSelect
              label="К какому сервису"
              data-testid="permission-service-select"
              value={serviceId}
              onChange={(event) => setServiceId(event.currentTarget.value)}
              data={[
                { value: "", label: "Не выбран" },
                ...config.services.map((service) => ({ value: service.id, label: service.name })),
              ]}
            />
            <TextInput
              label="Начало доступа"
              type="datetime-local"
              step={60}
              data-testid="permission-starts-at"
              value={startsAt}
              onChange={(event) => setStartsAt(event.currentTarget.value)}
            />
            <TextInput
              label="Окончание доступа"
              type="datetime-local"
              step={60}
              data-testid="permission-expires-at"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.currentTarget.value)}
            />
            <Button
              type="submit"
              data-testid="permission-add"
              disabled={!subject || !serviceId || !input.ok}
            >
              Выдать
            </Button>
          </Group>
        </form>
        {feedback && (
          <Text
            component="output"
            data-testid="permission-message"
            c={feedback.error ? "red" : undefined}
          >
            {feedback.text}
          </Text>
        )}
      </Stack>
    </Paper>
  );
};
