import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Edit3,
  GitFork,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import api from '../services/api';

export type TreeAccent = 'indigo' | 'amber' | 'emerald' | 'purple' | 'slate';

export interface TeamStructureBranch {
  id: string;
  leadLabel: string;
  title: string;
  teamId?: number | null;
  accent?: TreeAccent;
  members: string[];
}

export interface TeamStructureTree {
  rootName: string;
  rootTitle: string;
  updatedAt?: string;
  updatedByName?: string;
  branches: TeamStructureBranch[];
}

interface TeamOption {
  id: number;
  name: string;
  department?: { id: number; name: string } | null;
  lead?: { id: number; name: string } | null;
  members: Array<{ user: { id: number; name: string } }>;
}

interface EmployeeOption {
  id: number;
  name: string;
  role: string;
  designation?: string | null;
}

interface TeamHierarchyTreeProps {
  canEdit: boolean;
  teams: TeamOption[];
  employees: EmployeeOption[];
}

const ACCENT_STYLES: Record<
  TreeAccent,
  {
    headerBg: string;
    border: string;
    badge: string;
    dot: string;
    numBg: string;
  }
> = {
  indigo: {
    headerBg: 'bg-indigo-50/90 border-b border-indigo-100',
    border: 'border-indigo-200',
    badge: 'bg-indigo-100 text-indigo-800',
    dot: 'bg-indigo-500',
    numBg: 'bg-indigo-100 text-indigo-700',
  },
  amber: {
    headerBg: 'bg-amber-50/90 border-b border-amber-100',
    border: 'border-amber-200',
    badge: 'bg-amber-100 text-amber-800',
    dot: 'bg-amber-500',
    numBg: 'bg-amber-100 text-amber-800',
  },
  emerald: {
    headerBg: 'bg-emerald-50/90 border-b border-emerald-100',
    border: 'border-emerald-200',
    badge: 'bg-emerald-100 text-emerald-800',
    dot: 'bg-emerald-500',
    numBg: 'bg-emerald-100 text-emerald-700',
  },
  purple: {
    headerBg: 'bg-purple-50/90 border-b border-purple-100',
    border: 'border-purple-200',
    badge: 'bg-purple-100 text-purple-800',
    dot: 'bg-purple-500',
    numBg: 'bg-purple-100 text-purple-700',
  },
  slate: {
    headerBg: 'bg-gray-100/90 border-b border-gray-200',
    border: 'border-gray-200',
    badge: 'bg-gray-200 text-gray-800',
    dot: 'bg-gray-600',
    numBg: 'bg-gray-200 text-gray-700',
  },
};

const ACCENT_KEYS: TreeAccent[] = ['indigo', 'amber', 'emerald', 'purple', 'slate'];

export default function TeamHierarchyTree({
  canEdit,
  teams,
  employees,
}: TeamHierarchyTreeProps) {
  const [tree, setTree] = useState<TeamStructureTree | null>(null);
  const [draft, setDraft] = useState<TeamStructureTree | null>(null);
  const [isCustom, setIsCustom] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [memberInputs, setMemberInputs] = useState<Record<string, string>>({});
  const [collapsedMobile, setCollapsedMobile] = useState<Record<string, boolean>>({});

  const fetchStructure = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/teams/structure');
      setTree(data.tree);
      setIsCustom(Boolean(data.isCustom));
    } catch (err) {
      console.error('Failed to fetch team structure', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStructure();
  }, [fetchStructure]);

  const startEditing = () => {
    if (!tree) return;
    setDraft(JSON.parse(JSON.stringify(tree)));
    setIsEditing(true);
    setStatusMsg(null);
  };

  const cancelEditing = () => {
    setDraft(null);
    setIsEditing(false);
    setMemberInputs({});
    setStatusMsg(null);
  };

  const handleSave = async () => {
    if (!draft) return;
    const cleanRootName = draft.rootName.trim();
    if (!cleanRootName) {
      setStatusMsg({ type: 'error', text: 'Top root head name cannot be empty.' });
      return;
    }
    const cleanBranches = draft.branches.map((b, i) => ({
      id: b.id || `branch-${Date.now()}-${i}`,
      leadLabel: b.leadLabel.trim() || `Branch ${i + 1}`,
      title: b.title.trim(),
      teamId: b.teamId ?? null,
      accent: b.accent || 'indigo',
      members: b.members.map(m => m.trim()).filter(Boolean),
    }));

    setSaving(true);
    setStatusMsg(null);
    try {
      const { data } = await api.put('/teams/structure', {
        rootName: cleanRootName,
        rootTitle: draft.rootTitle.trim(),
        branches: cleanBranches,
      });
      setTree(data.tree);
      setIsCustom(true);
      setIsEditing(false);
      setDraft(null);
      setMemberInputs({});
      setStatusMsg({ type: 'success', text: 'Team structure updated for all members.' });
    } catch (err: any) {
      setStatusMsg({
        type: 'error',
        text: err?.response?.data?.message || 'Unable to save team structure.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncFromDb = async () => {
    if (
      isCustom &&
      !confirm('Reset custom tree layout and sync directly from active Teams in the database?')
    ) {
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const { data } = await api.delete('/teams/structure');
      setTree(data.tree);
      setIsCustom(false);
      if (isEditing) {
        setDraft(JSON.parse(JSON.stringify(data.tree)));
      }
      setStatusMsg({ type: 'success', text: 'Synced tree from current database teams.' });
    } catch (err: any) {
      setStatusMsg({
        type: 'error',
        text: err?.response?.data?.message || 'Unable to sync teams.',
      });
    } finally {
      setSaving(false);
    }
  };

  const updateBranch = (branchId: string, patch: Partial<TeamStructureBranch>) => {
    setDraft(prev =>
      prev
        ? {
            ...prev,
            branches: prev.branches.map(b => (b.id === branchId ? { ...b, ...patch } : b)),
          }
        : prev
    );
  };

  const addBranch = () => {
    const nextIdx = (draft?.branches.length || 0) % ACCENT_KEYS.length;
    const newBranch: TeamStructureBranch = {
      id: `branch-${Date.now()}`,
      leadLabel: 'New Lead / Group',
      title: 'Team Scope',
      teamId: null,
      accent: ACCENT_KEYS[nextIdx],
      members: [],
    };
    setDraft(prev => (prev ? { ...prev, branches: [...prev.branches, newBranch] } : prev));
  };

  const removeBranch = (branchId: string) => {
    setDraft(prev =>
      prev
        ? {
            ...prev,
            branches: prev.branches.filter(b => b.id !== branchId),
          }
        : prev
    );
  };

  const moveBranch = (index: number, direction: -1 | 1) => {
    setDraft(prev => {
      if (!prev) return prev;
      const target = index + direction;
      if (target < 0 || target >= prev.branches.length) return prev;
      const next = [...prev.branches];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, branches: next };
    });
  };

  const addMemberToBranch = (branchId: string, rawName?: string) => {
    const value = (rawName ?? memberInputs[branchId] ?? '').trim();
    if (!value) return;
    setDraft(prev =>
      prev
        ? {
            ...prev,
            branches: prev.branches.map(b =>
              b.id === branchId ? { ...b, members: [...b.members, value] } : b
            ),
          }
        : prev
    );
    if (rawName === undefined) {
      setMemberInputs(prev => ({ ...prev, [branchId]: '' }));
    }
  };

  const removeMemberFromBranch = (branchId: string, memberIndex: number) => {
    setDraft(prev =>
      prev
        ? {
            ...prev,
            branches: prev.branches.map(b =>
              b.id === branchId
                ? { ...b, members: b.members.filter((_, idx) => idx !== memberIndex) }
                : b
            ),
          }
        : prev
    );
  };

  const pullLinkedTeamMembers = (branchId: string, teamId: number) => {
    const team = teams.find(t => t.id === teamId);
    if (!team) return;
    const pulledMembers = team.members
      .filter(m => m.user.id !== team.lead?.id)
      .map(m => m.user.name);
    updateBranch(branchId, {
      teamId,
      leadLabel: team.lead?.name || team.name,
      title: team.lead ? team.name : team.department?.name || 'Team',
      members: pulledMembers,
    });
  };

  const activeTree = isEditing && draft ? draft : tree;

  const renderBranchEditorControls = (branch: TeamStructureBranch, idx: number, total: number) => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          {ACCENT_KEYS.map(key => (
            <button
              key={key}
              type="button"
              onClick={() => updateBranch(branch.id, { accent: key })}
              aria-label={`Set ${key} color`}
              className={`w-4 h-4 rounded-full ${ACCENT_STYLES[key].dot} ${
                (branch.accent || 'indigo') === key ? 'ring-2 ring-offset-1 ring-gray-900' : 'opacity-50 hover:opacity-100'
              }`}
            />
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => moveBranch(idx, -1)}
            className="p-1 rounded bg-white/80 hover:bg-white text-gray-600 border border-gray-200 disabled:opacity-30"
            title="Move left / up"
          >
            <ArrowLeft size={12} />
          </button>
          <button
            type="button"
            disabled={idx === total - 1}
            onClick={() => moveBranch(idx, 1)}
            className="p-1 rounded bg-white/80 hover:bg-white text-gray-600 border border-gray-200 disabled:opacity-30"
            title="Move right / down"
          >
            <ArrowRight size={12} />
          </button>
          <button
            type="button"
            onClick={() => removeBranch(branch.id)}
            className="p-1 rounded bg-red-50 hover:bg-red-100 text-red-600 border border-red-200"
            title="Delete branch"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      <input
        type="text"
        value={branch.leadLabel}
        onChange={e => updateBranch(branch.id, { leadLabel: e.target.value })}
        placeholder="Lead / Head (e.g. Parth / Shreya)"
        className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
      />
      <input
        type="text"
        value={branch.title}
        onChange={e => updateBranch(branch.id, { title: e.target.value })}
        placeholder="Role / Department (e.g. Tech Operations)"
        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
      />
      {teams.length > 0 && (
        <select
          value={branch.teamId || ''}
          onChange={e => {
            const val = e.target.value ? Number(e.target.value) : null;
            if (val) pullLinkedTeamMembers(branch.id, val);
            else updateBranch(branch.id, { teamId: null });
          }}
          className="w-full px-2 py-1.5 text-[11px] rounded-md border border-gray-300 bg-white text-gray-700"
        >
          <option value="">Link DB team (optional to pull members)...</option>
          {teams.map(t => (
            <option key={t.id} value={t.id}>
              Sync from: {t.name} ({t.members.length})
            </option>
          ))}
        </select>
      )}
    </div>
  );

  const renderBranchMembers = (branch: TeamStructureBranch, style: (typeof ACCENT_STYLES)['indigo']) => (
    <div className="p-3 space-y-2 bg-white flex-1 flex flex-col justify-between">
      {branch.members.length === 0 ? (
        <p className="text-xs text-gray-400 italic py-2 text-center">No members listed</p>
      ) : (
        <ol className="space-y-1.5">
          {branch.members.map((memberName, mIdx) => (
            <li
              key={`${branch.id}-m-${mIdx}`}
              className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-gray-50/80 border border-gray-100 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-5 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center shrink-0 ${style.numBg}`}
                >
                  {mIdx + 1}
                </span>
                <span className="font-medium text-gray-800 truncate">{memberName}</span>
              </div>
              {isEditing && (
                <button
                  type="button"
                  onClick={() => removeMemberFromBranch(branch.id, mIdx)}
                  className="text-red-400 hover:text-red-600 p-0.5 shrink-0"
                  aria-label={`Remove ${memberName}`}
                >
                  <X size={13} />
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {isEditing && (
        <div className="pt-2 mt-2 border-t border-gray-100 space-y-1.5">
          {employees.length > 0 && (
            <select
              value=""
              onChange={e => {
                if (e.target.value) {
                  addMemberToBranch(branch.id, e.target.value);
                }
              }}
              className="w-full px-2 py-1.5 text-[11px] rounded-md border border-gray-200 bg-gray-50 text-gray-700"
            >
              <option value="">+ Quick add from employees...</option>
              {employees.map(emp => (
                <option key={emp.id} value={emp.name}>
                  {emp.name} ({emp.designation || emp.role})
                </option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={memberInputs[branch.id] || ''}
              onChange={e =>
                setMemberInputs(prev => ({ ...prev, [branch.id]: e.target.value }))
              }
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addMemberToBranch(branch.id);
                }
              }}
              placeholder="Or type name & Enter..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => addMemberToBranch(branch.id)}
              className="px-2.5 py-1.5 rounded-md bg-[#111111] text-white text-xs font-semibold hover:bg-gray-800 shrink-0"
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="card p-6 flex items-center justify-center text-sm text-gray-500">
        Loading team structure tree...
      </div>
    );
  }

  if (!activeTree) return null;

  return (
    <div className="card p-4 sm:p-6 space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
            <GitFork size={18} className="text-indigo-600 shrink-0" />
            <span>Team Structure Tree</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                isCustom ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {isCustom ? 'Custom Tree' : 'Auto from Teams'}
            </span>
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            {canEdit
              ? 'Visual reporting hierarchy — Admins and Super Admins can edit heads, branches, and members.'
              : 'Visual organization & reporting hierarchy across all teams.'}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {!isEditing ? (
              <>
                {isCustom && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSyncFromDb}
                    className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw size={13} /> Sync Live Teams
                  </button>
                )}
                <button
                  type="button"
                  onClick={startEditing}
                  className="h-9 px-3.5 rounded-lg bg-[#111111] text-white hover:bg-gray-800 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Edit3 size={13} /> Edit Tree
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={addBranch}
                  className="h-9 px-3 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus size={14} /> Add Branch
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSyncFromDb}
                  className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <RefreshCw size={13} /> Sync DB
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={cancelEditing}
                  className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Save size={13} /> {saving ? 'Saving...' : 'Save Tree'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {statusMsg && (
        <div
          className={`px-3.5 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-red-50 border border-red-200 text-red-800'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {statusMsg.type === 'success' && <Check size={14} />}
            {statusMsg.text}
          </span>
          <button type="button" onClick={() => setStatusMsg(null)} className="opacity-60 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* DESKTOP ORG CHART TREE (md+) */}
      <div className="hidden md:block overflow-x-auto pb-2">
        <div className="min-w-[680px] flex flex-col items-center">
          {/* Root Node */}
          <div className="bg-[#111111] text-white rounded-xl px-5 py-3.5 shadow-md border border-gray-800 min-w-[240px] max-w-xs text-center">
            {isEditing ? (
              <div className="space-y-2 text-left">
                <p className="text-[10px] uppercase tracking-wider text-yellow-400 font-semibold flex items-center gap-1">
                  <Crown size={11} /> Top / Root Lead
                </p>
                <input
                  type="text"
                  value={activeTree.rootName}
                  onChange={e =>
                    setDraft(prev => (prev ? { ...prev, rootName: e.target.value } : prev))
                  }
                  placeholder="Head Name (e.g. Indrajit)"
                  className="w-full px-2.5 py-1.5 rounded-md bg-white text-gray-900 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
                <input
                  type="text"
                  value={activeTree.rootTitle}
                  onChange={e =>
                    setDraft(prev => (prev ? { ...prev, rootTitle: e.target.value } : prev))
                  }
                  placeholder="Role / Title (e.g. Operations Head)"
                  className="w-full px-2.5 py-1 rounded-md bg-gray-800 text-gray-100 border border-gray-700 text-[11px] focus:outline-none focus:ring-1 focus:ring-yellow-400"
                />
              </div>
            ) : (
              <>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-yellow-400/15 text-yellow-300 text-[10px] font-semibold mb-1">
                  <Crown size={11} /> Team Structure Head
                </div>
                <div className="text-base font-bold tracking-tight">{activeTree.rootName}</div>
                {activeTree.rootTitle && (
                  <div className="text-xs text-gray-300 mt-0.5">{activeTree.rootTitle}</div>
                )}
              </>
            )}
          </div>

          {activeTree.branches.length > 0 && (
            <>
              {/* Stem down from root */}
              <div className="w-0.5 h-7 bg-gray-300" />

              {/* Branches row with accurate horizontal & vertical org-chart lines */}
              <div className="w-full flex items-stretch justify-center">
                {activeTree.branches.map((branch, idx) => {
                  const accent = ACCENT_STYLES[branch.accent || 'indigo'] || ACCENT_STYLES.indigo;
                  const isFirst = idx === 0;
                  const isLast = idx === activeTree.branches.length - 1;
                  const total = activeTree.branches.length;
                  return (
                    <div
                      key={branch.id}
                      className="flex-1 min-w-[210px] max-w-[280px] flex flex-col items-center px-2"
                    >
                      {/* Connector bars */}
                      <div className="relative w-full h-6 flex justify-center">
                        {total > 1 && !isFirst && (
                          <div className="absolute top-0 left-0 w-1/2 border-t-2 border-gray-300" />
                        )}
                        {total > 1 && !isLast && (
                          <div className="absolute top-0 right-0 w-1/2 border-t-2 border-gray-300" />
                        )}
                        <div className="w-0.5 h-6 bg-gray-300" />
                      </div>

                      {/* Branch Card */}
                      <div
                        className={`w-full flex-1 flex flex-col rounded-xl border ${accent.border} bg-white shadow-sm overflow-hidden`}
                      >
                        <div className={`p-3 ${accent.headerBg}`}>
                          {isEditing ? (
                            renderBranchEditorControls(branch, idx, total)
                          ) : (
                            <div className="text-center space-y-1">
                              <div className="font-bold text-sm text-gray-900 leading-snug">
                                {branch.leadLabel}
                              </div>
                              {branch.title && (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${accent.badge}`}
                                >
                                  {branch.title}
                                </span>
                              )}
                              <div className="text-[11px] text-gray-500">
                                {branch.members.length} member{branch.members.length !== 1 ? 's' : ''}
                              </div>
                            </div>
                          )}
                        </div>
                        {renderBranchMembers(branch, accent)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* MOBILE VERTICAL INDENTED TREE (< md) */}
      <div className="md:hidden space-y-3">
        {/* Mobile Root Node */}
        <div className="bg-[#111111] text-white rounded-xl p-4 shadow-sm border border-gray-800">
          {isEditing ? (
            <div className="space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-yellow-400 font-semibold flex items-center gap-1">
                <Crown size={11} /> Top / Root Lead
              </p>
              <input
                type="text"
                value={activeTree.rootName}
                onChange={e =>
                  setDraft(prev => (prev ? { ...prev, rootName: e.target.value } : prev))
                }
                placeholder="Head Name (e.g. Indrajit)"
                className="w-full px-3 py-2 rounded-lg bg-white text-gray-900 text-sm font-bold"
              />
              <input
                type="text"
                value={activeTree.rootTitle}
                onChange={e =>
                  setDraft(prev => (prev ? { ...prev, rootTitle: e.target.value } : prev))
                }
                placeholder="Role / Title"
                className="w-full px-3 py-1.5 rounded-lg bg-gray-800 text-gray-100 border border-gray-700 text-xs"
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-yellow-300 uppercase tracking-wide">
                  <Crown size={11} /> Team Structure Head
                </div>
                <div className="text-base font-bold mt-0.5">{activeTree.rootName}</div>
                {activeTree.rootTitle && (
                  <div className="text-xs text-gray-300">{activeTree.rootTitle}</div>
                )}
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold">
                {activeTree.branches.length} Teams
              </span>
            </div>
          )}
        </div>

        {/* Indented Branch Tree */}
        {activeTree.branches.length > 0 && (
          <div className="ml-3.5 pl-4 border-l-2 border-gray-300 space-y-3">
            {activeTree.branches.map((branch, idx) => {
              const accent = ACCENT_STYLES[branch.accent || 'indigo'] || ACCENT_STYLES.indigo;
              const isCollapsed = !isEditing && Boolean(collapsedMobile[branch.id]);
              return (
                <div key={branch.id} className="relative">
                  {/* Horizontal connector tick */}
                  <span
                    aria-hidden="true"
                    className="absolute -left-4 top-5 w-4 h-0.5 bg-gray-300"
                  />
                  <div className={`rounded-xl border ${accent.border} bg-white shadow-sm overflow-hidden`}>
                    <div className={`p-3.5 ${accent.headerBg}`}>
                      {isEditing ? (
                        renderBranchEditorControls(branch, idx, activeTree.branches.length)
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedMobile(prev => ({
                              ...prev,
                              [branch.id]: !prev[branch.id],
                            }))
                          }
                          className="w-full flex items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-gray-900 truncate">
                              {branch.leadLabel}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {branch.title && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${accent.badge}`}
                                >
                                  {branch.title}
                                </span>
                              )}
                              <span className="text-[11px] text-gray-500">
                                {branch.members.length} member{branch.members.length !== 1 ? 's' : ''}
                              </span>
                            </div>
                          </div>
                          {isCollapsed ? (
                            <ChevronDown size={16} className="text-gray-500 shrink-0" />
                          ) : (
                            <ChevronUp size={16} className="text-gray-500 shrink-0" />
                          )}
                        </button>
                      )}
                    </div>
                    {!isCollapsed && renderBranchMembers(branch, accent)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeTree.branches.length === 0 && (
        <div className="py-6 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
          No branches in the tree yet. {canEdit ? 'Click "Edit Tree" → "Add Branch" to build your structure.' : ''}
        </div>
      )}
    </div>
  );
}
