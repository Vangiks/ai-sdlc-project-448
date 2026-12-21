import { Alert, Button, Group, List, Paper, Stack, Text, Title } from "@mantine/core";
import { useRef, useState } from "react";
import type { ImportPreview, ImportResult } from "../app";

type Props = {
  exportJson: () => string;
  preview: ImportPreview | undefined;
  onPrepare: (text: string) => string[] | undefined;
  onCancel: () => void;
  onConfirm: () => ImportResult | undefined;
};

const permissionChange = {
  added: "Появится",
  removed: "Будет удалено",
  changed: "Изменится",
  kept: "Сохранится отзыв",
};
const referenceLabels = {
  users: "Пользователи",
  groups: "Группы",
  services: "Сервисы",
};

export const ConfigTransfer = ({ exportJson, preview, onPrepare, onCancel, onConfirm }: Props) => {
  const [result, setResult] = useState<ImportResult>();
  const [errors, setErrors] = useState<string[]>();
  const lastRead = useRef(0);

  const handleConfirm = () => {
    const confirmed = onConfirm();
    if (confirmed) {
      setResult(confirmed);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    const read = ++lastRead.current;
    onCancel();
    setResult(undefined);
    setErrors(undefined);
    try {
      const text = await file.text();
      if (read === lastRead.current) {
        setErrors(onPrepare(text));
      }
    } catch {
      if (read === lastRead.current) {
        setErrors(["Не удалось прочитать файл"]);
      }
    }
  };

  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <Title order={2} size="h3">
          Конфигурация
        </Title>
        <Group>
          <Button
            component="a"
            variant="default"
            data-testid="export-link"
            download="access-policy-config.json"
            href={`data:application/json;charset=utf-8,${encodeURIComponent(exportJson())}`}
          >
            Экспортировать
          </Button>
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Импортировать конфигурацию"
            data-testid="import-input"
            onChange={(event) => {
              void handleFile(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </Group>
        {preview && (
          <Stack data-testid="import-preview">
            <Title order={3} size="h4">
              Предпросмотр импорта
            </Title>
            {preview.updated && (
              <Text component="output" size="sm">
                Конфигурация изменилась. Предпросмотр обновлён.
              </Text>
            )}
            {preview.rows.length === 0 && preview.references.length === 0 && (
              <Text data-testid="import-preview-empty">Различий нет</Text>
            )}
            {preview.rows.length > 0 && (
              <List style={{ overflowWrap: "anywhere" }}>
                {preview.rows.map(({ id, kind, description }) => (
                  <List.Item key={id} data-testid={`import-preview-${kind}-${id}`}>
                    {permissionChange[kind]} {id} — {description}
                  </List.Item>
                ))}
              </List>
            )}
            {preview.references.map(({ kind, added, removed, changed }) => (
              <Text key={kind} size="sm">
                {referenceLabels[kind]} — появится: {added}, будет удалено: {removed}, изменится:{" "}
                {changed}
              </Text>
            ))}
            <Group>
              <Button data-testid="import-confirm" onClick={handleConfirm}>
                Применить импорт
              </Button>
              <Button data-testid="import-cancel" variant="default" onClick={onCancel}>
                Отменить
              </Button>
            </Group>
          </Stack>
        )}
        {result && (
          <Text component="output" data-testid="import-status" style={{ overflowWrap: "anywhere" }}>
            Конфигурация заменена
            {result.preservedIds.length > 0 &&
              `. Сохранены местные отзывы (${result.preservedIds.length}) — ${result.preservedIds.join(", ")}`}
          </Text>
        )}
        {errors && (
          <Alert
            color="red"
            title="Файл не принят, конфигурация осталась прежней"
            data-testid="import-error"
          >
            <List>
              {errors.map((error) => (
                <List.Item key={error}>{error}</List.Item>
              ))}
            </List>
          </Alert>
        )}
      </Stack>
    </Paper>
  );
};
