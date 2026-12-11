import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  GitFork,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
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
    topBar: string;
    headerBg: string;
    border: string;
    badge: string;
    dot: string;
    numBg: string;
  }
> = {
  indigo: {
    topBar: 'bg-indigo-500',
    headerBg: 'bg-indigo-50/70 border-b border-indigo-100',
    border: 'border-indigo-200/90',
    badge: 'bg-indigo-100 text-indigo-800',
    dot: 'bg-indigo-500',
    numBg: 'bg-indigo-100 text-indigo-700',
  },
  amber: {
    topBar: 'bg-amber-400',
    headerBg: 'bg-amber-50/70 border-b border-amber-100',
    border: 'border-amber-200/90',
    badge: 'bg-amber-100 text-amber-800',
    dot: 'bg-amber-500',
    numBg: 'bg-amber-100 text-amber-800',
  },
  emerald: {
    topBar: 'bg-emerald-500',
    headerBg: 'bg-emerald-50/70 border-b border-emerald-100',
    border: 'border-emerald-200/90',
    badge: 'bg-emerald-100 text-emerald-800',
    dot: 'bg-emerald-500',
    numBg: 'bg-emerald-100 text-emerald-700',
  },
  purple: {
    topBar: 'bg-purple-500',
    headerBg: 'bg-purple-50/70 border-b border-purple-100',
    border: 'border-purple-200/90',
    badge: 'bg-purple-100 text-purple-800',
    dot: 'bg-purple-500',
    numBg: 'bg-purple-100 text-purple-700',
  },
  slate: {
    topBar: 'bg-slate-600',
    headerBg: 'bg-slate-50 border-b border-slate-200',
    border: 'border-slate-200',
    badge: 'bg-slate-200 text-slate-800',
    dot: 'bg-slate-600',
    numBg: 'bg-slate-200 text-slate-700',
  },
};

const ACCENT_KEYS: TreeAccent[] = ['indigo', 'amber', 'emerald', 'purple', 'slate'];

type InlineFieldTarget =
  | { kind: 'rootName' }
  | { kind: 'rootTitle' }
  | { kind: 'branchLead'; branchId: string }
  | { kind: 'branchTitle'; branchId: string }
  | { kind: 'member'; branchId: string; memberIdx: number };

export default function TeamHierarchyTree({
  canEdit,
  teams,
  employees,
}: TeamHierarchyTreeProps) {
  const [tree, setTree] = useState<TeamStructureTree | null>(null);
  const [isCustom, setIsCustom] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Direct inline editing states (no modal or global edit-mode toggle required)
  const [activeField, setActiveField] = useState<InlineFieldTarget | null>(null);
  const [fieldValue, setFieldValue] = useState('');
  const [addingMemberBranchId, setAddingMemberBranchId] = useState<string | null>(null);
  const [newMemberName, setNewMemberName] = useState('');
  const [collapsedMobile, setCollapsedMobile] = useState<Record<string, boolean>>({});

  const fetchStructure = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/teams/structure');
      const incoming = data.tree as TeamStructureTree;
      const custom = Boolean(data.isCustom);
      if (!custom && (/parth admin/i.test(incoming?.rootName || '') || /superadmin/i.test(incoming?.rootTitle || ''))) {
        incoming.rootName = 'Indrajit Sir';
        incoming.rootTitle = 'General Manager';
      }
      setTree(incoming);
      setIsCustom(custom);
    } catch (err) {
      console.error('Failed to fetch team structure', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStructure();
  }, [fetchStructure]);

  const persistTree = async (nextTree: TeamStructureTree) => {
    setTree(nextTree);
    setSaveState('saving');
    setErrorMsg(null);
    try {
      const { data } = await api.put('/teams/structure', {
        rootName: nextTree.rootName.trim() || 'Indrajit Sir',
        rootTitle: nextTree.rootTitle.trim(),
        branches: nextTree.branches.map((b, idx) => ({
          id: b.id || `branch-${Date.now()}-${idx}`,
          leadLabel: b.leadLabel.trim() || `Team ${idx + 1}`,
          title: b.title.trim(),
          teamId: b.teamId ?? null,
          accent: b.accent || 'indigo',
          members: b.members.map(m => m.trim()).filter(Boolean),
        })),
      });
      setTree(data.tree);
      setIsCustom(true);
      setSaveState('saved');
      setTimeout(() => {
        setSaveState(prev => (prev === 'saved' ? 'idle' : prev));
      }, 2000);
    } catch (err: any) {
      setSaveState('error');
      setErrorMsg(err?.response?.data?.message || 'Unable to save tree changes.');
    }
  };

  const handleSyncFromDb = async () => {
    if (
      isCustom &&
      !confirm('Reset custom structure and rebuild directly from active database Teams?')
    ) {
      return;
    }
    setSaveState('saving');
    setErrorMsg(null);
    try {
      const { data } = await api.delete('/teams/structure');
      setTree(data.tree);
      setIsCustom(false);
      setActiveField(null);
      setAddingMemberBranchId(null);
      setSaveState('saved');
      setTimeout(() => {
        setSaveState(prev => (prev === 'saved' ? 'idle' : prev));
      }, 2000);
    } catch (err: any) {
      setSaveState('error');
      setErrorMsg(err?.response?.data?.message || 'Unable to sync teams.');
    }
  };

  const isFieldActive = (candidate: InlineFieldTarget) => {
    if (!activeField || activeField.kind !== candidate.kind) return false;
    if (candidate.kind === 'branchLead' || candidate.kind === 'branchTitle') {
      return (activeField as any).branchId === candidate.branchId;
    }
    if (candidate.kind === 'member') {
      return (
        (activeField as any).branchId === candidate.branchId &&
        (activeField as any).memberIdx === candidate.memberIdx
      );
    }
    return true;
  };

  const beginInlineEdit = (target: InlineFieldTarget, initialVal: string) => {
    if (!canEdit) return;
    setActiveField(target);
    setFieldValue(initialVal);
  };

  const commitInlineEdit = async () => {
    if (!activeField || !tree) return;
    const trimmed = fieldValue.trim();
    const target = activeField;
    setActiveField(null);

    const nextTree: TeamStructureTree = JSON.parse(JSON.stringify(tree));
    if (target.kind === 'rootName') {
      if (!trimmed || trimmed === tree.rootName) return;
      nextTree.rootName = trimmed;
    } else if (target.kind === 'rootTitle') {
      if (trimmed === tree.rootTitle) return;
      nextTree.rootTitle = trimmed;
    } else if (target.kind === 'branchLead') {
      const b = nextTree.branches.find(x => x.id === target.branchId);
      if (!b || !trimmed || trimmed === b.leadLabel) return;
      b.leadLabel = trimmed;
    } else if (target.kind === 'branchTitle') {
      const b = nextTree.branches.find(x => x.id === target.branchId);
      if (!b || trimmed === b.title) return;
      b.title = trimmed;
    } else if (target.kind === 'member') {
      const b = nextTree.branches.find(x => x.id === target.branchId);
      if (!b) return;
      if (!trimmed) {
        b.members = b.members.filter((_, idx) => idx !== target.memberIdx);
      } else if (b.members[target.memberIdx] === trimmed) {
        return;
      } else {
        b.members[target.memberIdx] = trimmed;
      }
    }

    await persistTree(nextTree);
  };

  const handleAddBranch = async () => {
    if (!tree || !canEdit) return;
    const nextIdx = tree.branches.length % ACCENT_KEYS.length;
    const newBranchId = `branch-${Date.now()}`;
    const nextTree: TeamStructureTree = {
      ...tree,
      branches: [
        ...tree.branches,
        {
          id: newBranchId,
          leadLabel: 'Team Lead',
          title: 'Department / Scope',
          teamId: null,
          accent: ACCENT_KEYS[nextIdx],
          members: [],
        },
      ],
    };
    await persistTree(nextTree);
    setActiveField({ kind: 'branchLead', branchId: newBranchId });
    setFieldValue('Team Lead');
  };

  const handleDeleteBranch = async (branch: TeamStructureBranch) => {
    if (!tree || !canEdit) return;
    if (
      branch.members.length > 0 &&
      !confirm(`Remove "${branch.leadLabel}" (${branch.members.length} member(s)) from the tree?`)
    ) {
      return;
    }
    await persistTree({
      ...tree,
      branches: tree.branches.filter(b => b.id !== branch.id),
    });
  };

  const handleCycleAccent = async (branchId: string) => {
    if (!tree || !canEdit) return;
    const nextTree: TeamStructureTree = {
      ...tree,
      branches: tree.branches.map(b => {
        if (b.id !== branchId) return b;
        const currIdx = ACCENT_KEYS.indexOf(b.accent || 'indigo');
        return { ...b, accent: ACCENT_KEYS[(currIdx + 1) % ACCENT_KEYS.length] };
      }),
    };
    await persistTree(nextTree);
  };

  const handleMoveBranch = async (index: number, direction: -1 | 1) => {
    if (!tree || !canEdit) return;
    const target = index + direction;
    if (target < 0 || target >= tree.branches.length) return;
    const nextBranches = [...tree.branches];
    [nextBranches[index], nextBranches[target]] = [nextBranches[target], nextBranches[index]];
    await persistTree({ ...tree, branches: nextBranches });
  };

  const handleAddMember = async (branchId: string, nameToAdd?: string) => {
    if (!tree || !canEdit) return;
    const cleaned = (nameToAdd ?? newMemberName).trim();
    if (!cleaned) return;
    const nextTree: TeamStructureTree = {
      ...tree,
      branches: tree.branches.map(b =>
        b.id === branchId ? { ...b, members: [...b.members, cleaned] } : b
      ),
    };
    setNewMemberName('');
    await persistTree(nextTree);
  };

  const handleRemoveMember = async (branchId: string, memberIdx: number) => {
    if (!tree || !canEdit) return;
    const nextTree: TeamStructureTree = {
      ...tree,
      branches: tree.branches.map(b =>
        b.id === branchId
          ? { ...b, members: b.members.filter((_, i) => i !== memberIdx) }
          : b
      ),
    };
    await persistTree(nextTree);
  };

  const handlePullTeamToBranch = async (branchId: string, teamId: number) => {
    if (!tree || !canEdit) return;
    const matched = teams.find(t => t.id === teamId);
    if (!matched) return;
    const nextTree: TeamStructureTree = {
      ...tree,
      branches: tree.branches.map(b =>
        b.id === branchId
          ? {
              ...b,
              teamId,
              leadLabel: matched.lead?.name || matched.name,
              title: matched.lead ? matched.name : matched.department?.name || 'Team',
              members: matched.members
                .filter(m => m.user.id !== matched.lead?.id)
                .map(m => m.user.name),
            }
          : b
      ),
    };
    await persistTree(nextTree);
  };

  const renderBranchCard = (
    branch: TeamStructureBranch,
    idx: number,
    total: number,
    isMobile: boolean
  ) => {
    const accent = ACCENT_STYLES[branch.accent || 'indigo'] || ACCENT_STYLES.indigo;
    const isCollapsed = isMobile && Boolean(collapsedMobile[branch.id]);

    return (
      <div
        className={`w-full rounded-xl border ${accent.border} bg-white shadow-sm hover:shadow-md transition-shadow overflow-hidden group`}
      >
        <div className={`h-1 w-full ${accent.topBar}`} />
        <div className={`px-3.5 py-3 ${accent.headerBg}`}>
          {canEdit && (
            <div className="flex items-center justify-between gap-1 mb-2 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleCycleAccent(branch.id)}
                  className="p-1 rounded bg-white/90 hover:bg-white text-gray-600 border border-gray-200/80"
                  title="Change card color"
                >
                  <Palette size={11} />
                </button>
                {teams.length > 0 && (
                  <select
                    value={branch.teamId || ''}
                    onChange={e => {
                      const val = Number(e.target.value);
                      if (val) void handlePullTeamToBranch(branch.id, val);
                    }}
                    title="Pull members from a team"
                    className="max-w-[110px] px-1.5 py-0.5 text-[10px] rounded bg-white/90 border border-gray-200/80 text-gray-700"
                  >
                    <option value="">Sync team...</option>
                    {teams.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleMoveBranch(idx, -1)}
                  className="p-1 rounded bg-white/90 hover:bg-white text-gray-600 border border-gray-200/80 disabled:opacity-30"
                  title="Move left / up"
                >
                  <ArrowLeft size={11} />
                </button>
                <button
                  type="button"
                  disabled={idx === total - 1}
                  onClick={() => handleMoveBranch(idx, 1)}
                  className="p-1 rounded bg-white/90 hover:bg-white text-gray-600 border border-gray-200/80 disabled:opacity-30"
                  title="Move right / down"
                >
                  <ArrowRight size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteBranch(branch)}
                  className="p-1 rounded bg-white/90 hover:bg-red-50 text-red-500 border border-red-200/70"
                  title="Remove branch"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
          )}

          <div className={isMobile ? 'flex items-start justify-between gap-2' : 'text-center space-y-1.5'}>
            <div className="min-w-0 flex-1 space-y-1">
              {isFieldActive({ kind: 'branchLead', branchId: branch.id }) ? (
                <input
                  autoFocus
                  type="text"
                  value={fieldValue}
                  onChange={e => setFieldValue(e.target.value)}
                  onBlur={() => void commitInlineEdit()}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void commitInlineEdit();
                    if (e.key === 'Escape') setActiveField(null);
                  }}
                  className={`w-full px-2 py-1 text-sm font-bold rounded border border-indigo-400 bg-white text-gray-900 focus:outline-none ${
                    isMobile ? 'text-left' : 'text-center'
                  }`}
                />
              ) : (
                <div
                  onClick={() => beginInlineEdit({ kind: 'branchLead', branchId: branch.id }, branch.leadLabel)}
                  className={`font-bold text-sm text-gray-900 leading-snug inline-flex items-center gap-1 ${
                    canEdit ? 'cursor-pointer hover:text-indigo-700' : ''
                  }`}
                  title={canEdit ? 'Click to edit lead name' : undefined}
                >
                  <span className="truncate">{branch.leadLabel}</span>
                  {canEdit && <Pencil size={11} className="text-gray-400 opacity-0 group-hover:opacity-100 shrink-0" />}
                </div>
              )}

              <div>
                {isFieldActive({ kind: 'branchTitle', branchId: branch.id }) ? (
                  <input
                    autoFocus
                    type="text"
                    value={fieldValue}
                    onChange={e => setFieldValue(e.target.value)}
                    onBlur={() => void commitInlineEdit()}
                    onKeyDown={e => {
                      if (e.key === 'Enter') void commitInlineEdit();
                      if (e.key === 'Escape') setActiveField(null);
                    }}
                    placeholder="Scope / Department"
                    className={`w-full px-2 py-0.5 text-xs rounded border border-indigo-400 bg-white text-gray-800 focus:outline-none ${
                      isMobile ? 'text-left' : 'text-center'
                    }`}
                  />
                ) : (
                  <span
                    onClick={() =>
                      beginInlineEdit({ kind: 'branchTitle', branchId: branch.id }, branch.title || '')
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${accent.badge} ${
                      canEdit ? 'cursor-pointer hover:ring-1 hover:ring-indigo-400' : ''
                    }`}
                    title={canEdit ? 'Click to edit department / scope' : undefined}
                  >
                    {branch.title || (canEdit ? 'Add scope...' : 'Team')}
                  </span>
                )}
              </div>

              <div className="text-[11px] text-gray-500">
                {branch.members.length} member{branch.members.length !== 1 ? 's' : ''}
              </div>
            </div>

            {isMobile && (
              <button
                type="button"
                onClick={() =>
                  setCollapsedMobile(prev => ({ ...prev, [branch.id]: !prev[branch.id] }))
                }
                className="p-1.5 rounded-lg bg-white/80 text-gray-500 hover:text-gray-800 shrink-0"
                aria-label={isCollapsed ? 'Expand members' : 'Collapse members'}
              >
                {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
              </button>
            )}
          </div>
        </div>

        {!isCollapsed && (
          <div className="p-3 space-y-2 bg-white">
            {branch.members.length === 0 ? (
              <p className="text-xs text-gray-400 italic py-1.5 text-center">No members added</p>
            ) : (
              <ol className="space-y-1.5">
                {branch.members.map((memberName, mIdx) => (
                  <li
                    key={`${branch.id}-m-${mIdx}`}
                    className="group/member flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-gray-50/90 hover:bg-gray-100/80 border border-gray-100 text-xs transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center shrink-0 ${accent.numBg}`}
                      >
                        {mIdx + 1}
                      </span>
                      {isFieldActive({ kind: 'member', branchId: branch.id, memberIdx: mIdx }) ? (
                        <input
                          autoFocus
                          type="text"
                          value={fieldValue}
                          onChange={e => setFieldValue(e.target.value)}
                          onBlur={() => void commitInlineEdit()}
                          onKeyDown={e => {
                            if (e.key === 'Enter') void commitInlineEdit();
                            if (e.key === 'Escape') setActiveField(null);
                          }}
                          className="w-full px-1.5 py-0.5 text-xs font-medium rounded border border-indigo-400 bg-white focus:outline-none"
                        />
                      ) : (
                        <span
                          onClick={() =>
                            beginInlineEdit({ kind: 'member', branchId: branch.id, memberIdx: mIdx }, memberName)
                          }
                          className={`font-medium text-gray-800 truncate ${
                            canEdit ? 'cursor-pointer hover:text-indigo-700' : ''
                          }`}
                          title={canEdit ? 'Click to rename' : undefined}
                        >
                          {memberName}
                        </span>
                      )}
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(branch.id, mIdx)}
                        className="text-gray-400 hover:text-red-600 p-0.5 md:opacity-0 md:group-hover/member:opacity-100 transition-opacity shrink-0"
                        aria-label={`Remove ${memberName}`}
                        title="Remove"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}

            {canEdit && (
              addingMemberBranchId === branch.id ? (
                <div className="pt-2 border-t border-gray-100 space-y-1.5">
                  {employees.length > 0 && (
                    <select
                      value=""
                      onChange={e => {
                        if (e.target.value) {
                          void handleAddMember(branch.id, e.target.value);
                        }
                      }}
                      className="w-full px-2 py-1.5 text-[11px] rounded-md border border-gray-200 bg-gray-50 text-gray-700"
                    >
                      <option value="">Pick employee...</option>
                      {employees.map(emp => (
                        <option key={emp.id} value={emp.name}>
                          {emp.name} ({emp.designation || emp.role})
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="flex items-center gap-1">
                    <input
                      autoFocus
                      type="text"
                      value={newMemberName}
                      onChange={e => setNewMemberName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddMember(branch.id);
                        }
                        if (e.key === 'Escape') {
                          setAddingMemberBranchId(null);
                          setNewMemberName('');
                        }
                      }}
                      placeholder="Type name & Enter"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddMember(branch.id)}
                      className="px-2.5 py-1.5 rounded-md bg-[#111111] text-white text-xs font-semibold hover:bg-gray-800 shrink-0"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingMemberBranchId(null);
                        setNewMemberName('');
                      }}
                      className="p-1.5 text-gray-400 hover:text-gray-600"
                      aria-label="Close"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAddingMemberBranchId(branch.id);
                    setNewMemberName('');
                  }}
                  className="w-full py-1.5 rounded-lg border border-dashed border-gray-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-gray-500 hover:text-indigo-700 text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <Plus size={13} /> Add member
                </button>
              )
            )}
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="card p-6 flex items-center justify-center text-sm text-gray-500">
        Loading team structure tree...
      </div>
    );
  }

  if (!tree) return null;

  return (
    <div className="card p-4 sm:p-6 space-y-5 bg-gradient-to-b from-white to-slate-50/50">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-gray-900 flex flex-wrap items-center gap-2">
            <GitFork size={18} className="text-indigo-600 shrink-0" />
            <span>Team Structure</span>
            {saveState === 'saving' && (
              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-semibold">
                Saving...
              </span>
            )}
            {saveState === 'saved' && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold inline-flex items-center gap-1">
                <Check size={10} /> Saved
              </span>
            )}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            {canEdit
              ? 'Click any name, role, or card directly on the tree to edit — changes save automatically.'
              : 'Organization reporting hierarchy across all teams.'}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {isCustom && (
              <button
                type="button"
                onClick={handleSyncFromDb}
                className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50 text-xs font-medium inline-flex items-center gap-1"
                title="Reset custom tree to sync with database teams"
              >
                <RefreshCw size={12} /> Sync Teams
              </button>
            )}
            <button
              type="button"
              onClick={handleAddBranch}
              className="h-8 px-3 rounded-lg border border-gray-200 bg-white text-gray-800 hover:bg-gray-100 text-xs font-semibold inline-flex items-center gap-1 shadow-xs"
            >
              <Plus size={13} /> Add Branch
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      {/* DESKTOP ORG CHART TREE (md+) */}
      <div className="hidden md:block overflow-x-auto pb-2">
        <div className="min-w-[700px] flex flex-col items-center">
          {/* Top Root Card */}
          <div className="group/root relative bg-gradient-to-b from-[#1a1a1f] to-[#111114] text-white rounded-2xl px-7 py-4 shadow-lg border border-gray-800 min-w-[240px] max-w-xs text-center space-y-1">
            <div>
              {isFieldActive({ kind: 'rootName' }) ? (
                <input
                  autoFocus
                  type="text"
                  value={fieldValue}
                  onChange={e => setFieldValue(e.target.value)}
                  onBlur={() => void commitInlineEdit()}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void commitInlineEdit();
                    if (e.key === 'Escape') setActiveField(null);
                  }}
                  className="w-full px-2 py-1 rounded bg-white text-gray-900 text-base font-bold text-center focus:outline-none"
                />
              ) : (
                <div
                  onClick={() => beginInlineEdit({ kind: 'rootName' }, tree.rootName)}
                  className={`text-lg font-bold tracking-tight inline-flex items-center justify-center gap-1.5 ${
                    canEdit ? 'cursor-pointer hover:text-yellow-300 transition-colors' : ''
                  }`}
                  title={canEdit ? 'Click to edit head name' : undefined}
                >
                  <span>{tree.rootName}</span>
                  {canEdit && (
                    <Pencil size={12} className="text-gray-400 opacity-0 group-hover/root:opacity-100 transition-opacity" />
                  )}
                </div>
              )}
            </div>

            <div>
              {isFieldActive({ kind: 'rootTitle' }) ? (
                <input
                  autoFocus
                  type="text"
                  value={fieldValue}
                  onChange={e => setFieldValue(e.target.value)}
                  onBlur={() => void commitInlineEdit()}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void commitInlineEdit();
                    if (e.key === 'Escape') setActiveField(null);
                  }}
                  className="bg-gray-900 text-gray-200 px-2 py-0.5 rounded border border-gray-600 text-xs focus:outline-none text-center"
                />
              ) : (
                <span
                  onClick={() => beginInlineEdit({ kind: 'rootTitle' }, tree.rootTitle || '')}
                  className={`text-xs text-gray-300 ${canEdit ? 'cursor-pointer hover:underline' : ''}`}
                  title={canEdit ? 'Click to edit designation/role' : undefined}
                >
                  {tree.rootTitle || 'General Manager'}
                </span>
              )}
            </div>
          </div>

          {tree.branches.length > 0 && (
            <>
              {/* Center stem down from Root */}
              <div className="w-[2px] h-7 bg-slate-300" />

              {/* Seamless connector crossbar + naturally sized branch cards (items-start prevents tall empty boxes) */}
              <div className="w-full flex items-start justify-center">
                {tree.branches.map((branch, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === tree.branches.length - 1;
                  const total = tree.branches.length;
                  return (
                    <div
                      key={branch.id}
                      className="flex-1 min-w-[215px] max-w-[270px] flex flex-col items-center"
                    >
                      {/* Full-bleed horizontal & vertical connector lines (no horizontal padding so bars connect seamlessly!) */}
                      <div className="relative w-full h-7 flex justify-center">
                        {total > 1 && !isFirst && (
                          <div className="absolute top-0 left-0 w-1/2 h-[2px] bg-slate-300" />
                        )}
                        {total > 1 && !isLast && (
                          <div className="absolute top-0 right-0 w-1/2 h-[2px] bg-slate-300" />
                        )}
                        <div className="w-[2px] h-7 bg-slate-300" />
                        <div className="absolute -bottom-1 w-2 h-2 rounded-full bg-slate-400 ring-2 ring-white" />
                      </div>

                      {/* Padded card wrapper */}
                      <div className="w-full px-2 pt-1">
                        {renderBranchCard(branch, idx, total, false)}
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
        <div className="bg-gradient-to-r from-[#1a1a1f] to-[#111114] text-white rounded-xl p-4 shadow-sm border border-gray-800">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              {isFieldActive({ kind: 'rootName' }) ? (
                <input
                  autoFocus
                  type="text"
                  value={fieldValue}
                  onChange={e => setFieldValue(e.target.value)}
                  onBlur={() => void commitInlineEdit()}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void commitInlineEdit();
                    if (e.key === 'Escape') setActiveField(null);
                  }}
                  className="w-full px-2.5 py-1 rounded bg-white text-gray-900 text-sm font-bold"
                />
              ) : (
                <div
                  onClick={() => beginInlineEdit({ kind: 'rootName' }, tree.rootName)}
                  className={`text-base font-bold flex items-center gap-1.5 ${
                    canEdit ? 'cursor-pointer' : ''
                  }`}
                >
                  <span>{tree.rootName}</span>
                  {canEdit && <Pencil size={12} className="text-gray-400 shrink-0" />}
                </div>
              )}

              <div>
                {isFieldActive({ kind: 'rootTitle' }) ? (
                  <input
                    autoFocus
                    type="text"
                    value={fieldValue}
                    onChange={e => setFieldValue(e.target.value)}
                    onBlur={() => void commitInlineEdit()}
                    onKeyDown={e => {
                      if (e.key === 'Enter') void commitInlineEdit();
                      if (e.key === 'Escape') setActiveField(null);
                    }}
                    className="bg-gray-900 text-gray-200 px-2 py-0.5 rounded border border-gray-600 text-xs"
                  />
                ) : (
                  <span
                    onClick={() => beginInlineEdit({ kind: 'rootTitle' }, tree.rootTitle || '')}
                    className={`text-xs text-gray-300 ${canEdit ? 'cursor-pointer underline decoration-dotted' : ''}`}
                  >
                    {tree.rootTitle || 'General Manager'}
                  </span>
                )}
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold shrink-0">
              {tree.branches.length} Teams
            </span>
          </div>
        </div>

        {/* Vertical Indented Branch List */}
        {tree.branches.length > 0 && (
          <div className="ml-3.5 pl-4 border-l-2 border-slate-300 space-y-3">
            {tree.branches.map((branch, idx) => (
              <div key={branch.id} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-4 top-6 w-4 h-[2px] bg-slate-300"
                />
                {renderBranchCard(branch, idx, tree.branches.length, true)}
              </div>
            ))}
          </div>
        )}
      </div>

      {tree.branches.length === 0 && (
        <div className="py-6 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
          No team branches yet. {canEdit ? 'Click "Add Branch" above to start building the hierarchy.' : ''}
        </div>
      )}
    </div>
  );
}
