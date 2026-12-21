"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { RowAction } from "../kit/RowAction";
import { FilterBar } from "../kit/FilterBar";
import { useReveal } from "../kit/use-reveal";
import { RoleEditor } from "./RoleEditor";
import { useRoleLabel } from "./use-role-label";
import { builtInRole, type UserSet, type UserValues } from "./user-rules.ts";
import { fetchRoles, fetchUsers, type StaffRole, type StaffUser } from "./users-api";
import { PlusIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";

const NEW_ROLE = "new";

/** The roles list (name, code, users with names, permissions); a new role or one role's permissions open below it. */
export function RolesView({ values, set }: { values: UserValues; set: UserSet }) {
  const t = useTranslations("admin.users");
  const label = useRoleLabel();
  const { state, reload } = useLoad(
    useCallback(
      () => Promise.all([fetchRoles(), fetchUsers({ page: 1 }).catch(() => ({ items: [] as StaffUser[] }))]),
      []
    )
  );
  const detailRef = useReveal<HTMLDivElement>(values.role || null);
  const tableState: Load<readonly StaffRole[]> =
    state.status === "ready" ? { status: "ready", data: state.data[0] } : state;
  const staffList = state.status === "ready" ? state.data[1].items : [];
  const picked = state.status === "ready" ? state.data[0].find((role) => role.id === values.role) ?? null : null;

  const columns: Column<StaffRole>[] = [
    {
      key: "name", header: t("columns.role"), cell: (role) => (
        <button
          type="button" aria-current={values.role === role.id ? "true" : undefined} onClick={() => set({ role: role.id })}
          className={`text-start font-bold [overflow-wrap:anywhere] ${values.role === role.id ? "text-link" : ""}`}
        >
          {label(role)}
        </button>
      )
    },
    { key: "code", header: t("columns.code"), cell: (role) => (builtInRole(role.code) ? null : <span dir="ltr" className="font-mono text-xs">{role.code}</span>) },
    {
      key: "users",
      header: t("columns.users"),
      cell: (role) => {
        const members = staffList.filter((u) => u.roleIds.includes(role.id));
        if (members.length === 0) {
          return <span className="font-price font-bold text-text-3">{role.userCount}</span>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-price text-caption font-bold text-text-3">{role.userCount}</span>
            {members.slice(0, 6).map((member) => (
              <Link
                key={member.id}
                href={`/admin/users/${member.id}`}
                onClick={(event) => event.stopPropagation()}
                className="inline-flex items-center rounded-xs border border-border bg-surface-2 px-2 py-0.5 text-caption font-medium text-text transition-colors hover:border-primary hover:text-link"
              >
                {member.fullName}
              </Link>
            ))}
            {role.userCount > members.length ? (
              <span dir="ltr" className="text-caption text-text-3">+{role.userCount - members.length}</span>
            ) : null}
          </div>
        );
      }
    },
    { key: "permissions", header: t("columns.permissions"), align: "end", cell: (role) => <span className="font-price font-bold">{role.permissionCodes.length}</span> },
    actionsColumn((role) => <RowAction kind="view" subject={label(role)} current={values.role === role.id} onClick={() => set({ role: role.id })} />)
  ];

  return (
    <>
      <FilterBar actions={<Button variant="primary" icon={PlusIcon} onClick={() => set({ role: NEW_ROLE })}>{t("roleEditor.open")}</Button>}>
        <p className="m-0 text-sm text-text-3">{t("rolesHint")}</p>
      </FilterBar>
      <DataTable label={t("views.roles")} columns={columns} state={tableState} onRetry={reload} rowKey={(role) => role.id} empty={t("emptyRoles")} />
      <div ref={detailRef} className="scroll-mt-20 empty:hidden">
        {state.status === "ready" && values.role === NEW_ROLE ? (
          <RoleEditor roles={state.data[0]} key={NEW_ROLE} role={null} onClose={() => set({ role: "" })} onSaved={(id) => { reload(); set({ role: id ?? "" }); }} />
        ) : picked ? (
          <RoleEditor roles={tableState.status === "ready" ? tableState.data : []} key={picked.id} role={picked} onClose={() => set({ role: "" })} onSaved={() => reload()} />
        ) : null}
      </div>
    </>
  );
}
