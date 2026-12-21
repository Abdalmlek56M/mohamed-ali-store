import { useSession } from "@/features/auth/use-session";
import { useMessages, useTranslations } from "next-intl";
import { builtInRole, groupPermissions, groupTitleKey, permissionLabel, roleAssignment, toggle } from "./user-rules.ts";
import { useRoleLabel } from "./use-role-label";
import type { StaffRole } from "./users-api";

/** One checkbox per role (name, with the code in mono under it). */
export function RoleCheckboxes({ roles, selected, onChange, preview, disabled = false, inactive = false }: {
  roles: readonly StaffRole[];
  preview: ReturnType<typeof roleAssignment>;
  inactive?: boolean;
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  disabled?: boolean;
}) {
  const label = useRoleLabel();
  const t = useTranslations("admin.users.rolesCard");
  return (
    <>
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {roles.map((role) => (
        <li key={role.id}>
          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-surface-2 px-3 py-1.5 text-sm">
            <input
              type="checkbox" disabled={disabled || preview.blocked.has(role.id)} checked={selected.includes(role.id)}
              onChange={(event) => onChange(toggle(selected, role.id, event.target.checked))} className="h-5 w-5 accent-primary"
            />
            <span className="flex min-w-0 flex-col">
              <span className="font-bold [overflow-wrap:anywhere]">{label(role)}</span>
              {preview.blocked.has(role.id) && <span className="text-caption text-text-2">{t("restricted")}</span>}
              {builtInRole(role.code) ? null : <span dir="ltr" className="font-mono text-[11px] text-text-3">{role.code}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
    <PermissionSummary preview={preview} inactive={inactive} />
    </>
  );
}

export function useRolePreview(roles: readonly StaffRole[], before: readonly string[], after: readonly string[]) {
  const session = useSession();
  return roleAssignment(roles, before, after, session.status === "signedIn" ? session.user : null);
}

function PermissionSummary({ preview, inactive }: { preview: ReturnType<typeof roleAssignment>; inactive: boolean }) {
  const t = useTranslations("admin.users.rolesCard");
  const groups = useTranslations("admin.users.permissions.groups");
  const { labels } = useMessages().admin.users.permissions;
  if (preview.incomplete) return <p role="alert" className="text-small text-danger">{t("incomplete")}</p>;
  const codes = [...preview.permissions, ...preview.removed];
  return (
    <div className="my-2 flex flex-col gap-2 rounded-2xl border border-border bg-surface px-3 py-2">
      <div aria-live="polite" className="flex flex-wrap items-center gap-2 text-small">
        <strong>{t("total", { count: preview.permissions.length })}</strong>
        {preview.granted.length > 0 && <span className="text-success">{t("added", { count: preview.granted.length })}</span>}
        {preview.removed.length > 0 && <span className="text-danger">{t("removed", { count: preview.removed.length })}</span>}
      </div>
      {inactive && <p className="m-0 text-caption text-text-2">{t("inactive")}</p>}
      {!preview.allowed && <p className="m-0 text-small text-danger">{t("cannotEdit")}</p>}
      {codes.length > 0 && (
        <details>
          <summary className="cursor-pointer py-3 text-small font-semibold text-link">{t("inspect")}</summary>
          <div className="max-h-72 overflow-y-auto">
            {groupPermissions(codes).map(group => {
              const key = groupTitleKey(group.prefix);
              return (
                <div key={group.prefix} className="border-t border-border py-2">
                  <strong className="text-caption">{key ? groups(key) : group.prefix}</strong>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0 pt-2">
                    {group.codes.map(code => (
                      <li key={code} className="flex flex-wrap justify-between gap-1 text-small [overflow-wrap:anywhere]">
                        <bdi>{permissionLabel(code, labels) ?? code}</bdi>
                        {preview.granted.includes(code) && <span className="text-success">{t("grant")}</span>}
                        {preview.removed.includes(code) && <span className="text-danger">{t("revoke")}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}
