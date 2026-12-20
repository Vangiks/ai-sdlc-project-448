export type User = { id: string; name: string; groupIds: string[] };

export type Group = { id: string; name: string };

export type Service = { id: string; name: string };

export type Subject = { type: "user" | "group"; id: string };

export type PermissionInterval = { startsAt: string; expiresAt: string };

export type Permission = {
  id: string;
  subject: Subject;
  serviceId: string;
  revokedAt?: string;
} & Partial<PermissionInterval>;

export type Config = {
  users: User[];
  groups: Group[];
  services: Service[];
  permissions: Permission[];
};
