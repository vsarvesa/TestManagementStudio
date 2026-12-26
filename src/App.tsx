import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlaskConical,
  LayoutDashboard,
  Layers,
  Flag,
  Link2,
  History,
  Plus,
  RotateCcw,
  CheckCircle2,
  FolderPlus,
  Sun,
  Moon,
  Search,
  BookOpen,
  ArrowLeft,
  Settings,
} from 'lucide-react';
import type { StudioDatabase } from './types';
import { api } from './api';
import { ProjectSelectorView } from './components/ProjectSelectorView';
import { DashboardView } from './components/DashboardView';
import { SuitesAndCasesView } from './components/SuitesAndCasesView';
import { MilestonesAndRegressionView } from './components/MilestonesAndRegressionView';
import { JiraStoriesView } from './components/JiraStoriesView';
import { HistoryView } from './components/HistoryView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { IntegrationsPage } from './components/IntegrationsPage';
import { Modal } from './components/Modal';

type Tab = 'dashboard' | 'suites' | 'milestones' | 'jira' | 'knowledge' | 'history' | 'settings';
type StudioVibe = 'dark' | 'light';

const PROJECT_COLORS = ['#6366f1', '#10b981', '#0ea5e9', '#f59e0b', '#ec4899', '#8b5cf6'];

export function App() {
  const [db, setDb] = useState<StudioDatabase | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [selectedSuiteId, setSelectedSuiteId] = useState<string | null>(null);
  const [vibe, setVibe] = useState<StudioVibe>(() => {
    const saved = localStorage.getItem('testcraft_vibe');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('testcraft_vibe', vibe);
    document.documentElement.setAttribute('data-vibe', vibe);
    document.documentElement.classList.toggle('dark', vibe === 'dark');
    document.documentElement.style.colorScheme = vibe;
  }, [vibe]);

  useEffect(() => {
    if (activeProjectId) {
      localStorage.setItem('testcraft_active_project', activeProjectId);
    }
  }, [activeProjectId]);

  useEffect(() => {
    localStorage.setItem('testcraft_active_tab', activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (selectedSuiteId) {
      localStorage.setItem('testcraft_selected_suite', selectedSuiteId);
    } else {
      localStorage.removeItem('testcraft_selected_suite');
    }
  }, [selectedSuiteId]);

  const [showProjectModal, setShowProjectModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdQuery('');
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  const [projForm, setProjForm] = useState({
    name: '',
    key: '',
    description: '',
    color: '#6366f1',
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const refresh = useCallback(async () => {
    const data = await api.getStudio();
    setDb(data);
    setActiveProjectId((prev) => {
      if (prev && data.projects.some((p) => p.id === prev)) return prev;
      return '';
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const activeProject = useMemo(
    () => (activeProjectId ? db?.projects.find((p) => p.id === activeProjectId) || null : null),
    [db, activeProjectId]
  );

  const projectSuites = useMemo(
    () => (db && activeProject ? db.suites.filter((s) => s.projectId === activeProject.id) : []),
    [db, activeProject]
  );

  const projectCases = useMemo(
    () => (db && activeProject ? db.testCases.filter((tc) => tc.projectId === activeProject.id) : []),
    [db, activeProject]
  );

  const projectMilestones = useMemo(
    () => (db && activeProject ? db.milestones.filter((m) => m.projectId === activeProject.id) : []),
    [db, activeProject]
  );

  const projectRegSuites = useMemo(
    () => (db && activeProject ? db.regressionSuites.filter((r) => r.projectId === activeProject.id) : []),
    [db, activeProject]
  );

  const projectHistory = useMemo(
    () => (db && activeProject ? db.executionHistory.filter((h) => h.projectId === activeProject.id) : []),
    [db, activeProject]
  );

  const projectJiraStories = useMemo(
    () => (db && activeProject ? db.jiraStories.filter((j) => j.projectId === activeProject.id) : []),
    [db, activeProject]
  );

  const projectKnowledgeDocs = useMemo(
    () => (db && activeProject ? (db.knowledgeDocs || []).filter((k) => k.projectId === activeProject.id) : []),
    [db, activeProject]
  );

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projForm.name.trim() || !projForm.key.trim()) return;
    const created = await api.createProject(projForm);
    setProjForm({ name: '', key: '', description: '', color: '#6366f1' });
    setShowProjectModal(false);
    setActiveProjectId(created.id);
    setActiveTab('dashboard');
    setSelectedSuiteId(null);
    await refresh();
    showToast(`Created project "${created.name}" (${created.key})`);
  };

  const selectProject = (id: string) => {
    setActiveProjectId(id);
    setActiveTab('dashboard');
    setSelectedSuiteId(null);
  };

  if (!db) {
    return (
      <div className="h-screen w-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Loading TestCraft Studio...
      </div>
    );
  }

  return (
    <>
      {!activeProject ? (
        <ProjectSelectorView
          db={db}
          vibe={vibe}
          onToggleVibe={setVibe}
          onSelectProject={selectProject}
          onOpenNewProject={() => setShowProjectModal(true)}
          onResetDemo={async () => {
            await api.resetDemo();
            await refresh();
            showToast('Demo data restored');
          }}
        />
      ) : (
        <div className="h-screen w-screen studio-canvas flex overflow-hidden transition-colors duration-300">
      {/* Left Studio Sidebar */}
      <aside className="w-64 shrink-0 studio-sidebar border-r flex flex-col justify-between p-4">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5 px-1">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shadow-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <FlaskConical className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                TestCraft Studio
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                QA & Regression Hub
              </div>
            </div>
          </div>

          {/* Project Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={() => {
                  setActiveProjectId('');
                  setSelectedSuiteId(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-indigo-400"
              >
                <ArrowLeft className="w-3 h-3" />
                All Projects
              </button>
              <button
                onClick={() => setShowProjectModal(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
              >
                <Plus className="w-3 h-3" />
                New
              </button>
            </div>
            <select
              value={activeProject?.id || ''}
              onChange={(e) => selectProject(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-medium text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              {db.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.key}] {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setCmdQuery('');
                setShowCommandPalette(true);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400 hover:border-indigo-500/50 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5" />
                Quick Jump...
              </span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Navigation */}
          <nav className="space-y-1">
            {[
              { id: 'dashboard' as Tab, label: 'Dashboard', icon: LayoutDashboard, count: null as number | null },
              { id: 'suites' as Tab, label: 'Suites & Test Cases', icon: Layers, count: projectCases.length },
              {
                id: 'milestones' as Tab,
                label: 'Milestones & Regression',
                icon: Flag,
                count: projectRegSuites.length,
              },
              { id: 'jira' as Tab, label: 'Jira User Stories', icon: Link2, count: projectJiraStories.length },
              { id: 'knowledge' as Tab, label: 'Knowledge Base', icon: BookOpen, count: projectKnowledgeDocs.length },
              { id: 'history' as Tab, label: 'Execution History', icon: History, count: projectHistory.length },
              { id: 'settings' as Tab, label: 'Integrations & Settings', icon: Settings, count: null as number | null },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all border ${
                    isActive ? 'studio-nav-active' : 'border-transparent hover:bg-slate-500/10'
                  }`}
                  style={!isActive ? { color: 'var(--text-secondary)' } : undefined}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.count !== null && (
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Actions */}
        <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          {/* Eye-Friendly Light / Dark Toggle */}
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setVibe('light')}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                vibe === 'light' ? 'studio-nav-active shadow-xs' : 'hover:bg-slate-500/10'
              }`}
              style={vibe !== 'light' ? { color: 'var(--text-secondary)' } : undefined}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setVibe('dark')}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                vibe === 'dark' ? 'studio-nav-active shadow-xs' : 'hover:bg-slate-500/10'
              }`}
              style={vibe !== 'dark' ? { color: 'var(--text-secondary)' } : undefined}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>

          {activeProject && (
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-[11px] space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: activeProject.color }} />
                <span className="font-semibold text-slate-200 truncate">{activeProject.name}</span>
              </div>
              <div className="text-slate-500">
                {projectSuites.length} suites • {projectMilestones.length} milestones
              </div>
            </div>
          )}

          <button
            onClick={async () => {
              await api.resetDemo();
              await refresh();
              showToast('Demo data restored');
            }}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Demo Workspace
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden p-5 gap-4">
          <div className="flex-1 min-h-0">
            {activeTab === 'dashboard' && (
              <DashboardView
                project={activeProject}
                suites={projectSuites}
                testCases={projectCases}
                milestones={projectMilestones}
                regressionSuites={projectRegSuites}
                regressionItems={db.regressionItems}
                history={projectHistory}
                jiraStories={projectJiraStories}
                onNavigateTab={setActiveTab}
                onOpenSuite={(suiteId) => {
                  setSelectedSuiteId(suiteId);
                  setActiveTab('suites');
                }}
              />
            )}

            {activeTab === 'suites' && (
              <SuitesAndCasesView
                project={activeProject}
                suites={projectSuites}
                testCases={projectCases}
                executionHistory={projectHistory}
                jiraStories={projectJiraStories}
                knowledgeDocs={projectKnowledgeDocs}
                aiConfig={db.aiConfig}
                selectedSuiteId={selectedSuiteId}
                onSelectSuite={setSelectedSuiteId}
                onOpenAiSettings={() => setActiveTab('settings')}
                onRefresh={refresh}
                onToast={showToast}
              />
            )}

            {activeTab === 'milestones' && (
              <MilestonesAndRegressionView
                project={activeProject}
                milestones={projectMilestones}
                regressionSuites={projectRegSuites}
                regressionItems={db.regressionItems}
                suites={projectSuites}
                testCases={projectCases}
                onRefresh={refresh}
                onToast={showToast}
              />
            )}

            {activeTab === 'jira' && (
              <JiraStoriesView
                project={activeProject}
                jiraStories={projectJiraStories}
                jiraConfig={db.jiraConfigs?.[activeProject.id]}
                aiConfig={db.aiConfig}
                suites={projectSuites}
                testCases={projectCases}
                knowledgeDocs={projectKnowledgeDocs}
                onRefresh={refresh}
                onOpenSuite={(suiteId) => {
                  setSelectedSuiteId(suiteId);
                  setActiveTab('suites');
                }}
                onOpenSettings={() => setActiveTab('settings')}
                onToast={showToast}
              />
            )}

            {activeTab === 'knowledge' && (
              <KnowledgeBaseView
                project={activeProject}
                docs={projectKnowledgeDocs}
                suites={projectSuites}
                testCases={projectCases}
                aiConfig={db.aiConfig}
                onOpenAiSettings={() => setActiveTab('settings')}
                onRefresh={refresh}
                onToast={showToast}
              />
            )}

            {activeTab === 'history' && <HistoryView history={projectHistory} testCases={projectCases} />}

            {activeTab === 'settings' && (
              <IntegrationsPage
                project={activeProject}
                jiraConfig={db.jiraConfigs?.[activeProject.id]}
                aiConfig={db.aiConfig}
                onRefresh={refresh}
                onToast={showToast}
              />
            )}
          </div>
      </main>
      </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 border border-emerald-500/40 text-emerald-300 text-xs font-medium shadow-2xl">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Modal: Create Project */}
      <Modal open={showProjectModal} onClose={() => setShowProjectModal(false)} title="Create Project">
        <form onSubmit={handleCreateProject} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Project Name *</label>
              <input
                type="text"
                required
                value={projForm.name}
                onChange={(e) => setProjForm({ ...projForm, name: e.target.value })}
                placeholder="e.g., Mobile Banking App"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Key *</label>
              <input
                type="text"
                required
                maxLength={8}
                value={projForm.key}
                onChange={(e) => setProjForm({ ...projForm, key: e.target.value.toUpperCase() })}
                placeholder="BANK"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={2}
              value={projForm.description}
              onChange={(e) => setProjForm({ ...projForm, description: e.target.value })}
              placeholder="Brief overview of the product under test..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">Accent Color</label>
            <div className="flex items-center gap-2">
              {PROJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setProjForm({ ...projForm, color: c })}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    projForm.color === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowProjectModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Create Project
            </button>
          </div>
        </form>
      </Modal>
      {/* Modal: Command Palette (Ctrl+K) */}
      <Modal
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        title="Quick Jump"
        subtitle={`Search across ${activeProject?.name || 'project'} test cases, suites, milestones, and Jira stories`}
        maxWidth="max-w-xl"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
              placeholder="Type TC-101, suite name, milestone, or Jira key..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60 border border-slate-800 rounded-xl bg-slate-950/60">
            {projectCases
              .filter((tc) => {
                if (!cmdQuery.trim()) return true;
                const q = cmdQuery.toLowerCase();
                return tc.caseKey.toLowerCase().includes(q) || tc.title.toLowerCase().includes(q);
              })
              .slice(0, 6)
              .map((tc) => (
                <button
                  key={tc.id}
                  type="button"
                  onClick={() => {
                    setSelectedSuiteId(tc.suiteId);
                    setActiveTab('suites');
                    setShowCommandPalette(false);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-800/40 text-xs"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold text-indigo-400 shrink-0">{tc.caseKey}</span>
                    <span className="text-slate-100 truncate">{tc.title}</span>
                  </span>
                  <span className="text-[10px] text-slate-500 shrink-0">Test Case</span>
                </button>
              ))}

            {projectSuites
              .filter((s) => !cmdQuery.trim() || s.name.toLowerCase().includes(cmdQuery.toLowerCase()))
              .slice(0, 4)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedSuiteId(s.id);
                    setActiveTab('suites');
                    setShowCommandPalette(false);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-800/40 text-xs"
                >
                  <span className="text-slate-100 truncate font-medium">{s.name}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">Suite</span>
                </button>
              ))}

            {projectJiraStories
              .filter(
                (j) =>
                  !cmdQuery.trim() ||
                  j.storyKey.toLowerCase().includes(cmdQuery.toLowerCase()) ||
                  j.title.toLowerCase().includes(cmdQuery.toLowerCase())
              )
              .slice(0, 4)
              .map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => {
                    setActiveTab('jira');
                    setShowCommandPalette(false);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-800/40 text-xs"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold text-blue-400 shrink-0">{j.storyKey}</span>
                    <span className="text-slate-100 truncate">{j.title}</span>
                  </span>
                  <span className="text-[10px] text-slate-500 shrink-0">Jira Story</span>
                </button>
              ))}
          </div>
        </div>
      </Modal>
    </>
  );
}

export default App;
