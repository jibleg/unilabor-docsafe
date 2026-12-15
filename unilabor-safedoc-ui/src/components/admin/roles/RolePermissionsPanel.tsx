import { ChevronDown, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { RbacPermission, RbacRoleDetail } from '../../../types/models';
import { Toggle } from '../../Toggle';
import { closureSignWarning, diffOf, groupByModule, groupByTopic, permissionMatches, permissionText, plural } from './rolesModel';
import { ModuleHeading, SaveBar, SearchField } from './rolesUi';

interface Props {
  role: RbacRoleDetail;
  permissions: RbacPermission[];
  draft: Set<string>;
  saving: boolean;
  onChange: (draft: Set<string>) => void;
  onSave: () => void;
}

/**
 * Qué puede hacer el rol. Abre con su módulo desplegado; los demás, cerrados con su
 * conteo, porque casi ningún rol cruza módulos. Nada se guarda hasta confirmarlo.
 */
export const RolePermissionsPanel = ({ role, permissions, draft, saving, onChange, onSave }: Props) => {
  const [search, setSearch] = useState('');
  const [onlyOn, setOnlyOn] = useState(false);
  const saved = new Set(role.permissions);
  const groups = groupByModule(permissions, role.module_code);
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(groups.filter(([, list], i) => (role.module_code ? i === 0 : list.some((p) => saved.has(p.code)))).map(([code]) => code)),
  );
  const filtering = Boolean(search.trim()) || onlyOn;
  // Con «Solo encendidos», lo recién apagado sigue a la vista hasta guardar.
  const visible = (p: RbacPermission) => permissionMatches(p, search) && (!onlyOn || draft.has(p.code) || saved.has(p.code));
  const warning = closureSignWarning(role.module_code, draft);

  const set = (codes: string[], on: boolean) => {
    const next = new Set(draft);
    for (const code of codes) if (on) next.add(code); else next.delete(code);
    onChange(next);
  };
  const toggleOpen = (code: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(code)) next.add(code);
      return next;
    });
  const shown = groups.map(([code, list]) => ({ code, list, rows: list.filter(visible) })).filter((g) => g.rows.length > 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-[220px] flex-1"><SearchField value={search} onChange={setSearch} placeholder="Buscar permiso" /></div>
        <Toggle module="ADMIN" checked={onlyOn} onChange={setOnlyOn} label="Solo encendidos" />
      </div>

      {warning && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {warning}
        </p>
      )}

      {shown.map(({ code, list, rows }) => {
        const expanded = filtering || open.has(code);
        const on = list.filter((p) => draft.has(p.code)).length;
        const all = on === list.length;
        return (
          <section key={code} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center sm:flex-nowrap sm:pr-3">
              <button type="button" className="flex min-w-0 basis-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50" aria-expanded={expanded} disabled={filtering} onClick={() => toggleOpen(code)}>
                <ModuleHeading code={code} />
                <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                  <span className={on ? 'font-semibold text-indigo-900' : 'text-slate-500'}>{on ? `${on} de ${list.length}` : 'Sin acceso'}</span>
                  {!filtering && <ChevronDown size={16} className={`text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden />}
                </span>
              </button>
              {expanded && !filtering && (
                <button type="button" className="mb-2 ml-auto mr-2 sm:mb-0 sm:mr-0 shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-50" onClick={() => set(list.map((p) => p.code), !all)}>
                  {all ? 'Apagar todos' : 'Encender todos'}
                </button>
              )}
            </div>
            {expanded && (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {groupByTopic(rows).map(([topic, items]) => (
                  <div key={topic} className="grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[150px_minmax(0,1fr)]">
                    <h4 className="pt-1 text-xs font-semibold text-slate-600">{topic}</h4>
                    <ul>
                      {items.map((permission) => {
                        const changed = draft.has(permission.code) !== saved.has(permission.code);
                        return (
                          <li key={permission.id}>
                            <label className={`flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm ${changed ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
                              <Toggle module="ADMIN" checked={draft.has(permission.code)} onChange={(next) => set([permission.code], next)} />
                              <span className="min-w-0">
                                <span className="block text-slate-800">{permissionText(permission)}</span>
                                <span className="block break-all font-mono text-[11px] text-slate-500">{permission.code}</span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {!shown.length && <p className="py-8 text-center text-sm text-slate-500">{onlyOn && !search ? 'Este rol no tiene permisos encendidos.' : 'Ningún permiso coincide.'}</p>}

      <SaveBar
        {...diffOf(role.permissions, draft)}
        impact={role.user_count ? `se aplica a ${plural(role.user_count, 'persona', 'personas')}` : 'nadie tiene este rol todavía'}
        saveLabel="Guardar permisos"
        saving={saving}
        onSave={onSave}
        onDiscard={() => onChange(new Set(role.permissions))}
      />
    </div>
  );
};
