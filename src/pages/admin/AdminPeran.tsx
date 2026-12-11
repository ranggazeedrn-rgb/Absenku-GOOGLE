import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { CustomRole, PermissionKey, User, UserRole } from '../../types/absenku.js';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
  getAssignedRole,
  getDefaultRoleIdForBase,
  getEffectiveRoleName,
  resolveEffectivePermissions,
} from '../../utils/rbac.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { EmptyState } from '../../components/ui/StateViews.js';

type TabKey = 'roles' | 'matrix' | 'users';
type OverrideMode = 'default' | 'grant' | 'revoke';

const PERMISSION_GROUPS = [
  'Menu Siswa PKL',
  'Menu Pembimbing',
  'Menu Admin & Master Data',
  'Kapabilitas Aksi',
] as const;

function baseRoleLabel(role: UserRole): string {
  if (role === 'siswa') return 'Siswa PKL';
  if (role === 'pembimbing') return 'Pembimbing';
  return 'Admin';
}

function baseRoleBadgeStyle(role: UserRole): string {
  if (role === 'admin') return 'bg-brand-50 text-brand-700 border-brand-200/70';
  if (role === 'pembimbing') return 'bg-sky-50 text-sky-700 border-sky-200/70';
  return 'bg-slate-100 text-slate-700 border-slate-200/80';
}

export function AdminPeran({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    roles,
    users,
    saveRole,
    toggleRoleActive,
    deleteRole,
    updateUserAccess,
  } = useApp();

  const [activeTab, setActiveTab] = useState<TabKey>('roles');
  const [roleSearch, setRoleSearch] = useState('');

  // Create / Edit Role Sheet state
  const [roleFormOpen, setRoleFormOpen] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | undefined>(undefined);
  const [editingIsSystem, setEditingIsSystem] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [roleBase, setRoleBase] = useState<UserRole>('pembimbing');
  const [rolePerms, setRolePerms] = useState<Set<PermissionKey>>(
    new Set(DEFAULT_ROLE_PERMISSIONS.pembimbing)
  );
  const [roleFormError, setRoleFormError] = useState('');
  const [isSavingRole, setIsSavingRole] = useState(false);

  // Matrix Tab state
  const [matrixRoleId, setMatrixRoleId] = useState<string>(roles[0]?.id ?? 'role-admin');
  const [matrixDraftPerms, setMatrixDraftPerms] = useState<Set<PermissionKey> | null>(null);
  const [isSavingMatrix, setIsSavingMatrix] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<CustomRole | null>(null);

  // User Access Tab state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
  const [accessTarget, setAccessTarget] = useState<User | null>(null);
  const [accessCustomRoleId, setAccessCustomRoleId] = useState<string>('role-siswa');
  const [accessGrant, setAccessGrant] = useState<Set<PermissionKey>>(new Set());
  const [accessRevoke, setAccessRevoke] = useState<Set<PermissionKey>>(new Set());
  const [isSavingAccess, setIsSavingAccess] = useState(false);

  const userCountByRole = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of users) {
      const rid = u.customRoleId ?? getDefaultRoleIdForBase(u.role);
      map.set(rid, (map.get(rid) ?? 0) + 1);
    }
    return map;
  }, [users]);

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        baseRoleLabel(r.baseRole).toLowerCase().includes(q)
    );
  }, [roles, roleSearch]);

  const selectedMatrixRole = useMemo(
    () => roles.find((r) => r.id === matrixRoleId) ?? roles[0],
    [roles, matrixRoleId]
  );

  const currentMatrixPerms = useMemo(() => {
    if (matrixDraftPerms) return matrixDraftPerms;
    return new Set<PermissionKey>(selectedMatrixRole?.permissions ?? []);
  }, [matrixDraftPerms, selectedMatrixRole]);

  const hasMatrixChanges = useMemo(() => {
    if (!matrixDraftPerms || !selectedMatrixRole) return false;
    if (matrixDraftPerms.size !== selectedMatrixRole.permissions.length) return true;
    return selectedMatrixRole.permissions.some((p) => !matrixDraftPerms.has(p));
  }, [matrixDraftPerms, selectedMatrixRole]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      const assignedId = u.customRoleId ?? getDefaultRoleIdForBase(u.role);
      if (userRoleFilter !== 'all' && assignedId !== userRoleFilter) return false;
      if (!q) return true;
      const roleLabel = getEffectiveRoleName(u, roles).toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        roleLabel.includes(q) ||
        (u.nis ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, roles, userSearch, userRoleFilter]);

  const openCreateRole = (template?: CustomRole) => {
    setEditingRoleId(undefined);
    setEditingIsSystem(false);
    setRoleName(template ? `${template.name} (Salinan)` : '');
    setRoleDesc(template ? template.description : '');
    const nextBase = template ? template.baseRole : 'pembimbing';
    setRoleBase(nextBase);
    setRolePerms(
      new Set<PermissionKey>(template ? template.permissions : DEFAULT_ROLE_PERMISSIONS[nextBase])
    );
    setRoleFormError('');
    setRoleFormOpen(true);
  };

  const openEditRole = (role: CustomRole) => {
    setEditingRoleId(role.id);
    setEditingIsSystem(role.isSystem);
    setRoleName(role.name);
    setRoleDesc(role.description);
    setRoleBase(role.baseRole);
    setRolePerms(new Set<PermissionKey>(role.permissions));
    setRoleFormError('');
    setRoleFormOpen(true);
  };

  const handleBaseChangeInModal = (nextBase: UserRole) => {
    setRoleBase(nextBase);
    if (!editingRoleId) {
      setRolePerms(new Set(DEFAULT_ROLE_PERMISSIONS[nextBase]));
    }
  };

  const toggleRoleModalPermission = (key: PermissionKey) => {
    if (editingRoleId === 'role-admin' && (key === 'admin-peran' || key === 'action.manage_roles' || key === 'admin-dasbor')) {
      return;
    }
    setRolePerms((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSubmitRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roleName.trim().length < 3) {
      setRoleFormError('Nama peran minimal 3 karakter.');
      return;
    }
    if (rolePerms.size === 0) {
      setRoleFormError('Pilih minimal 1 izin menu atau kapabilitas aksi.');
      return;
    }
    setIsSavingRole(true);
    const ok = await saveRole({
      id: editingRoleId,
      name: roleName.trim(),
      description: roleDesc.trim(),
      baseRole: roleBase,
      permissions: Array.from(rolePerms),
    });
    setIsSavingRole(false);
    if (ok) {
      setRoleFormOpen(false);
    }
  };

  const handleSelectMatrixRole = (roleId: string) => {
    setMatrixRoleId(roleId);
    setMatrixDraftPerms(null);
  };

  const toggleMatrixPermission = (key: PermissionKey) => {
    if (!selectedMatrixRole) return;
    if (
      selectedMatrixRole.id === 'role-admin' &&
      (key === 'admin-peran' || key === 'action.manage_roles' || key === 'admin-dasbor')
    ) {
      return;
    }
    const next = new Set(currentMatrixPerms);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setMatrixDraftPerms(next);
  };

  const toggleMatrixGroup = (group: (typeof PERMISSION_GROUPS)[number], selectAll: boolean) => {
    if (!selectedMatrixRole) return;
    const next = new Set(currentMatrixPerms);
    const items = PERMISSION_CATALOG.filter((p) => p.group === group);
    for (const item of items) {
      if (selectAll) {
        next.add(item.key);
      } else {
        if (
          selectedMatrixRole.id === 'role-admin' &&
          (item.key === 'admin-peran' || item.key === 'action.manage_roles' || item.key === 'admin-dasbor')
        ) {
          continue;
        }
        next.delete(item.key);
      }
    }
    setMatrixDraftPerms(next);
  };

  const handleSaveMatrix = async () => {
    if (!selectedMatrixRole) return;
    setIsSavingMatrix(true);
    const ok = await saveRole({
      id: selectedMatrixRole.id,
      name: selectedMatrixRole.name,
      description: selectedMatrixRole.description,
      baseRole: selectedMatrixRole.baseRole,
      permissions: Array.from(currentMatrixPerms),
      active: selectedMatrixRole.active,
    });
    setIsSavingMatrix(false);
    if (ok) {
      setMatrixDraftPerms(null);
    }
  };

  const openUserAccessEditor = (u: User) => {
    setAccessTarget(u);
    setAccessCustomRoleId(u.customRoleId ?? getDefaultRoleIdForBase(u.role));
    setAccessGrant(new Set(u.permissionOverrides?.grant ?? []));
    setAccessRevoke(new Set(u.permissionOverrides?.revoke ?? []));
  };

  const setUserPermissionOverrideMode = (key: PermissionKey, mode: OverrideMode) => {
    if (
      accessTarget?.id === 'adm-1' &&
      mode === 'revoke' &&
      (key === 'admin-peran' || key === 'action.manage_roles' || key === 'admin-dasbor')
    ) {
      return;
    }
    const nextGrant = new Set(accessGrant);
    const nextRevoke = new Set(accessRevoke);
    nextGrant.delete(key);
    nextRevoke.delete(key);
    if (mode === 'grant') nextGrant.add(key);
    if (mode === 'revoke') nextRevoke.add(key);
    setAccessGrant(nextGrant);
    setAccessRevoke(nextRevoke);
  };

  const handleSaveUserAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessTarget) return;
    setIsSavingAccess(true);
    const ok = await updateUserAccess(accessTarget.id, {
      customRoleId: accessCustomRoleId,
      permissionOverrides: {
        grant: Array.from(accessGrant),
        revoke: Array.from(accessRevoke),
      },
    });
    setIsSavingAccess(false);
    if (ok) {
      setAccessTarget(null);
    }
  };

  const previewAccessRole = roles.find((r) => r.id === accessCustomRoleId);
  const previewRolePerms = useMemo(
    () => new Set<PermissionKey>(previewAccessRole?.permissions ?? []),
    [previewAccessRole]
  );

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Manajemen Peran & Akses"
        subtitle="Buat role kustom, atur izin per menu, dan sesuaikan akses tiap pengguna"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Summary KPI Banner */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70">
            <span className="text-xs font-medium text-slate-500">Total Peran</span>
            <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
              {roles.length}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70">
            <span className="text-xs font-medium text-slate-500">Peran Kustom</span>
            <p className="text-2xl font-extrabold text-brand-700 tabular-nums mt-1">
              {roles.filter((r) => !r.isSystem).length}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70">
            <span className="text-xs font-medium text-slate-500">Katalog Izin Menu</span>
            <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
              {PERMISSION_CATALOG.length}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70">
            <span className="text-xs font-medium text-slate-500">Akses Kustom User</span>
            <p className="text-2xl font-extrabold text-sky-700 tabular-nums mt-1">
              {
                users.filter(
                  (u) =>
                    (u.permissionOverrides?.grant?.length ?? 0) > 0 ||
                    (u.permissionOverrides?.revoke?.length ?? 0) > 0
                ).length
              }
            </p>
          </div>
        </section>

        {/* Sub-navigation Tabs */}
        <div
          role="tablist"
          aria-label="Bagian manajemen peran"
          className="bg-white rounded-2xl p-1.5 shadow-xs border border-slate-200/70 grid grid-cols-3 gap-1.5"
        >
          {[
            { id: 'roles' as const, label: 'Daftar Peran', Icon: Shield },
            { id: 'matrix' as const, label: 'Izin Menu', Icon: SlidersHorizontal },
            { id: 'users' as const, label: 'Akses Pengguna', Icon: UserCog },
          ].map((tab) => {
            const Icon = tab.Icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                  active
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: DAFTAR PERAN */}
        {activeTab === 'roles' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Cari peran"
                  value={roleSearch}
                  onChange={(e) => setRoleSearch(e.target.value)}
                  placeholder="Cari nama peran atau deskripsi..."
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <button
                type="button"
                onClick={() => openCreateRole()}
                className="min-h-[48px] px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Peran Baru</span>
              </button>
            </div>

            {filteredRoles.length === 0 ? (
              <EmptyState
                icon={Shield}
                title="Peran Tidak Ditemukan"
                description="Coba kata kunci lain atau buat peran baru sesuai kebutuhan operasional."
                actionLabel="Tambah Peran Baru"
                onAction={() => openCreateRole()}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredRoles.map((role) => {
                  const userCount = userCountByRole.get(role.id) ?? 0;
                  return (
                    <article
                      key={role.id}
                      className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h2 className="text-base font-bold text-slate-900 truncate">
                                {role.name}
                              </h2>
                              {role.isSystem ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold">
                                  <Lock className="w-3 h-3" /> Bawaan
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-50 text-brand-700 text-[11px] font-semibold">
                                  Kustom
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {role.description}
                            </p>
                          </div>
                          <StatusBadge status={role.active ? 'aktif' : 'nonaktif'} size="xs" />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`px-2.5 py-1 rounded-lg border font-semibold ${baseRoleBadgeStyle(
                              role.baseRole
                            )}`}
                          >
                            Basis: {baseRoleLabel(role.baseRole)}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-700 font-semibold inline-flex items-center gap-1.5 tabular-nums">
                            <Users className="w-3.5 h-3.5 text-slate-500" />
                            {userCount} Pengguna
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-700 font-semibold inline-flex items-center gap-1.5 tabular-nums">
                            <KeyRound className="w-3.5 h-3.5 text-brand-600" />
                            {role.permissions.length} Izin Aktif
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setMatrixRoleId(role.id);
                            setMatrixDraftPerms(null);
                            setActiveTab('matrix');
                          }}
                          className="min-h-[42px] px-3.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Atur Izin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditRole(role)}
                          aria-label={`Edit ${role.name}`}
                          className="min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openCreateRole(role)}
                          aria-label={`Duplikat ${role.name}`}
                          className="min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Duplikat</span>
                        </button>
                        {!role.isSystem && (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleRoleActive(role.id)}
                              aria-label={role.active ? `Nonaktifkan ${role.name}` : `Aktifkan ${role.name}`}
                              className="min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-amber-50 hover:text-amber-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span>{role.active ? 'Nonaktif' : 'Aktifkan'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(role)}
                              aria-label={`Hapus ${role.name}`}
                              className="min-h-[42px] px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: MATRIKS IZIN MENU */}
        {activeTab === 'matrix' && selectedMatrixRole && (
          <section className="space-y-4">
            <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-0 space-y-1">
                <label htmlFor="matrix-role-select" className="block text-xs font-semibold text-slate-500">
                  Pilih Peran yang Dikonfigurasi
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    id="matrix-role-select"
                    value={selectedMatrixRole.id}
                    onChange={(e) => handleSelectMatrixRole(e.target.value)}
                    className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({baseRoleLabel(r.baseRole)}) {!r.active ? '· Nonaktif' : ''}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs font-semibold text-brand-700 bg-brand-50 px-2.5 py-1.5 rounded-lg tabular-nums">
                    {currentMatrixPerms.size} / {PERMISSION_CATALOG.length} Izin Aktif
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hasMatrixChanges && (
                  <button
                    type="button"
                    onClick={() => setMatrixDraftPerms(null)}
                    className="min-h-[46px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Batal</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!hasMatrixChanges || isSavingMatrix}
                  onClick={handleSaveMatrix}
                  className="min-h-[46px] px-5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-45 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingMatrix ? 'Menyimpan...' : 'Simpan Izin Peran'}</span>
                </button>
              </div>
            </div>

            {selectedMatrixRole.id === 'role-admin' && (
              <div className="rounded-2xl bg-brand-50/70 border border-brand-200/80 p-3.5 flex items-start gap-2.5 text-xs text-brand-900">
                <ShieldCheck className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" />
                <span>
                  Izin inti <strong>Dasbor Admin</strong>, <strong>Manajemen Peran</strong>, dan{' '}
                  <strong>Kelola Peran &amp; Hak Akses</strong> selalu dipertahankan pada peran
                  Admin Kampus untuk mencegah terkuncinya akses administrator sistem.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {PERMISSION_GROUPS.map((group) => {
                const items = PERMISSION_CATALOG.filter((p) => p.group === group);
                const enabledCount = items.filter((p) => currentMatrixPerms.has(p.key)).length;
                return (
                  <div
                    key={group}
                    className="bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/70 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{group}</h3>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {enabledCount} dari {items.length} izin aktif
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleMatrixGroup(group, true)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-[11px] font-bold"
                        >
                          Pilih Semua
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMatrixGroup(group, false)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-semibold"
                        >
                          Kosongkan
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {items.map((perm) => {
                        const checked = currentMatrixPerms.has(perm.key);
                        const locked =
                          selectedMatrixRole.id === 'role-admin' &&
                          (perm.key === 'admin-peran' ||
                            perm.key === 'action.manage_roles' ||
                            perm.key === 'admin-dasbor');
                        return (
                          <label
                            key={perm.key}
                            className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                              locked ? 'cursor-not-allowed opacity-85' : 'cursor-pointer'
                            } ${
                              checked
                                ? 'border-brand-300 bg-brand-50/40'
                                : 'border-slate-200/70 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => toggleMatrixPermission(perm.key)}
                              className="mt-0.5 w-5 h-5 rounded accent-brand-600 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-xs sm:text-sm font-bold text-slate-900">
                                  {perm.label}
                                </span>
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                  {perm.key}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                {perm.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 3: HAK AKSES PENGGUNA */}
        {activeTab === 'users' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Cari pengguna untuk atur hak akses"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama, email, NIM, atau nama peran..."
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <select
                aria-label="Filter peran pengguna"
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value)}
                className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-800"
              >
                <option value="all">Semua Peran</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            {filteredUsers.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Pengguna Tidak Ditemukan"
                description="Coba ubah filter peran atau kata kunci pencarian."
              />
            ) : (
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200/70 divide-y divide-slate-100 overflow-hidden">
                {filteredUsers.map((u) => {
                  const assignedRole = getAssignedRole(u, roles);
                  const grantCount = u.permissionOverrides?.grant?.length ?? 0;
                  const revokeCount = u.permissionOverrides?.revoke?.length ?? 0;
                  const effectiveCount = resolveEffectivePermissions(u, roles).size;

                  return (
                    <div
                      key={u.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-brand-100 text-brand-700 font-bold text-xs flex items-center justify-center shrink-0">
                          {u.avatarInitials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 truncate">{u.name}</p>
                            {!u.active && <StatusBadge status="nonaktif" size="xs" />}
                          </div>
                          <p className="text-xs text-slate-500 truncate">{u.email}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${baseRoleBadgeStyle(
                                assignedRole?.baseRole ?? u.role
                              )}`}
                            >
                              {getEffectiveRoleName(u, roles)}
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              · {effectiveCount} izin aktif
                            </span>
                            {grantCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-bold tabular-nums">
                                +{grantCount} Izinkan
                              </span>
                            )}
                            {revokeCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[11px] font-bold tabular-nums">
                                -{revokeCount} Cabut
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openUserAccessEditor(u)}
                        className="min-h-[44px] px-4 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
                      >
                        <UserCog className="w-4 h-4" />
                        <span>Atur Akses</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* BottomSheet: Tambah / Edit Peran */}
      <BottomSheet
        open={roleFormOpen}
        onClose={() => setRoleFormOpen(false)}
        title={editingRoleId ? 'Edit Peran & Izin Menu' : 'Buat Peran Baru'}
        subtitle="Tentukan identitas peran dan pilih menu atau aksi yang diizinkan"
        maxWidthClass="sm:max-w-2xl"
      >
        <form onSubmit={handleSubmitRole} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="role-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Peran
              </label>
              <input
                id="role-name"
                type="text"
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="Contoh: Koordinator Akademik"
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label htmlFor="role-base" className="block text-xs font-semibold text-slate-700 mb-1">
                Peran Dasar (Tampilan Portal)
              </label>
              <select
                id="role-base"
                value={roleBase}
                disabled={editingIsSystem}
                onChange={(e) => handleBaseChangeInModal(e.target.value as UserRole)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                <option value="siswa">Portal Siswa PKL</option>
                <option value="pembimbing">Portal Pembimbing</option>
                <option value="admin">Portal Admin</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="role-desc" className="block text-xs font-semibold text-slate-700 mb-1">
              Deskripsi Peran
            </label>
            <textarea
              id="role-desc"
              rows={2}
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              placeholder="Jelaskan tanggung jawab dan batasan akses peran ini..."
              className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Izin Menu &amp; Kapabilitas ({rolePerms.size} dipilih)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRolePerms(new Set(DEFAULT_ROLE_PERMISSIONS[roleBase]))}
                  className="text-xs font-semibold text-brand-700 hover:underline"
                >
                  Gunakan Preset {baseRoleLabel(roleBase)}
                </button>
              </div>
            </div>

            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {PERMISSION_GROUPS.map((group) => {
                const items = PERMISSION_CATALOG.filter((p) => p.group === group);
                return (
                  <div key={group} className="rounded-xl border border-slate-200/80 p-3 space-y-2">
                    <p className="text-xs font-bold text-slate-700">{group}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {items.map((perm) => {
                        const checked = rolePerms.has(perm.key);
                        const locked =
                          editingRoleId === 'role-admin' &&
                          (perm.key === 'admin-peran' ||
                            perm.key === 'action.manage_roles' ||
                            perm.key === 'admin-dasbor');
                        return (
                          <label
                            key={perm.key}
                            className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer ${
                              checked
                                ? 'border-brand-300 bg-brand-50/60 text-brand-900 font-semibold'
                                : 'border-slate-200/70 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => toggleRoleModalPermission(perm.key)}
                              className="w-4 h-4 rounded accent-brand-600 shrink-0"
                            />
                            <span className="truncate">{perm.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {roleFormError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-semibold">
              {roleFormError}
            </div>
          )}

          <button
            type="submit"
            disabled={isSavingRole}
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>
              {isSavingRole
                ? 'Menyimpan...'
                : editingRoleId
                ? 'Simpan Perubahan Peran'
                : 'Buat Peran Sekarang'}
            </span>
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Atur Hak Akses Individual Pengguna */}
      <BottomSheet
        open={Boolean(accessTarget)}
        onClose={() => setAccessTarget(null)}
        title={`Hak Akses: ${accessTarget?.name ?? ''}`}
        subtitle={
          accessTarget
            ? `${accessTarget.email} · Atur peran dan pengecualian izin menu khusus`
            : undefined
        }
        maxWidthClass="sm:max-w-2xl"
      >
        {accessTarget && (
          <form onSubmit={handleSaveUserAccess} className="space-y-4">
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
              <label htmlFor="user-access-role" className="block text-xs font-bold text-slate-800">
                Peran yang Ditetapkan
              </label>
              <select
                id="user-access-role"
                value={accessCustomRoleId}
                onChange={(e) => setAccessCustomRoleId(e.target.value)}
                disabled={accessTarget.id === 'adm-1'}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 disabled:bg-slate-100"
              >
                {roles
                  .filter((r) => r.active || r.id === accessCustomRoleId)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} (Portal {baseRoleLabel(r.baseRole)})
                    </option>
                  ))}
              </select>
              {accessTarget.id === 'adm-1' && (
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                  Administrator utama tetap memakai peran Admin Kampus agar akses manajemen selalu terjaga.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  Pengecualian Izin Spesifik (Override per Menu)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Pilih Bawaan untuk mengikuti role, atau Izinkan/Cabut khusus untuk akun ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAccessGrant(new Set());
                  setAccessRevoke(new Set());
                }}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
              >
                Reset Override
              </button>
            </div>

            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              {PERMISSION_GROUPS.map((group) => {
                const items = PERMISSION_CATALOG.filter((p) => p.group === group);
                return (
                  <div key={group} className="rounded-xl border border-slate-200/80 divide-y divide-slate-100">
                    <div className="px-3.5 py-2 bg-slate-50 text-xs font-bold text-slate-700 rounded-t-xl">
                      {group}
                    </div>
                    {items.map((perm) => {
                      const mode: OverrideMode = accessGrant.has(perm.key)
                        ? 'grant'
                        : accessRevoke.has(perm.key)
                        ? 'revoke'
                        : 'default';
                      const roleDefaultAllows = previewRolePerms.has(perm.key);
                      const effectiveAllows =
                        mode === 'grant' ? true : mode === 'revoke' ? false : roleDefaultAllows;
                      const lockRevoke =
                        accessTarget.id === 'adm-1' &&
                        (perm.key === 'admin-peran' ||
                          perm.key === 'action.manage_roles' ||
                          perm.key === 'admin-dasbor');

                      return (
                        <div
                          key={perm.key}
                          className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-slate-900">
                                {perm.label}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  effectiveAllows
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {effectiveAllows ? 'Diizinkan' : 'Tidak Aktif'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              Bawaan role: {roleDefaultAllows ? 'Aktif' : 'Nonaktif'}
                            </p>
                          </div>

                          <div
                            role="group"
                            aria-label={`Override izin ${perm.label}`}
                            className="inline-flex rounded-xl bg-slate-100 p-1 shrink-0"
                          >
                            {(
                              [
                                { id: 'default' as const, label: 'Bawaan' },
                                { id: 'grant' as const, label: 'Izinkan' },
                                { id: 'revoke' as const, label: 'Cabut' },
                              ] as const
                            ).map((opt) => {
                              const selected = mode === opt.id;
                              const disabled = lockRevoke && opt.id === 'revoke';
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => setUserPermissionOverrideMode(perm.key, opt.id)}
                                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-40 ${
                                    selected
                                      ? opt.id === 'grant'
                                        ? 'bg-emerald-600 text-white'
                                        : opt.id === 'revoke'
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-white text-slate-900 shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={isSavingAccess}
              className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingAccess ? 'Menyimpan...' : 'Simpan Hak Akses Pengguna'}</span>
            </button>
          </form>
        )}
      </BottomSheet>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteRole(deleteTarget.id);
        }}
        title="Hapus Peran Kustom?"
        description={`Peran "${deleteTarget?.name ?? ''}" akan dihapus. Pengguna yang sebelumnya memakai peran ini akan otomatis dikembalikan ke peran bawaan dasarnya.`}
        confirmLabel="Ya, Hapus Peran"
        tone="danger"
      />
    </div>
  );
}
