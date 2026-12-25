import React from 'react';
import {
  FlaskConical,
  Plus,
  Layers,
  Flag,
  Link2,
  ArrowRight,
  Sun,
  Moon,
  RotateCcw,
} from 'lucide-react';
import type { StudioDatabase } from '../types';

interface Props {
  db: StudioDatabase;
  vibe: 'dark' | 'light';
  onToggleVibe: (vibe: 'dark' | 'light') => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onResetDemo: () => void;
}

export function ProjectSelectorView({
  db,
  vibe,
  onToggleVibe,
  onSelectProject,
  onOpenNewProject,
  onResetDemo,
}: Props) {
  return (
    <div className="h-screen w-screen studio-canvas flex flex-col overflow-y-auto">
      {/* Top Bar */}
      <header
        className="px-8 py-4 border-b flex items-center justify-between shrink-0"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shadow-sm"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <FlaskConical className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-100">TestCraft Studio</div>
            <div className="text-[11px] text-slate-400">QA &amp; Regression Management Hub</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => onToggleVibe('light')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                vibe === 'light' ? 'studio-nav-active' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onToggleVibe('dark')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                vibe === 'dark' ? 'studio-nav-active' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>

          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Demo
          </button>
        </div>
      </header>

      {/* Center Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-100">Select a Project</h1>
            <p className="text-sm text-slate-400 mt-1">
              Choose a project to open its Dashboard, Test Case Suites, Milestones, and Jira workspace — or create a new project.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewProject}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Create New Project
          </button>
        </div>

        {/* Project Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {db.projects.map((p) => {
            const suiteCount = db.suites.filter((s) => s.projectId === p.id).length;
            const caseCount = db.testCases.filter((tc) => tc.projectId === p.id).length;
            const msCount = db.milestones.filter((m) => m.projectId === p.id).length;
            const jiraCount = db.jiraStories.filter((j) => j.projectId === p.id).length;

            return (
              <div
                key={p.id}
                onClick={() => onSelectProject(p.id)}
                className="group cursor-pointer p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 hover:border-indigo-500/50 transition-all flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-800 text-slate-200">
                        {p.key}
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all" />
                  </div>

                  <div>
                    <h2 className="text-base font-semibold text-slate-100 group-hover:text-indigo-300 transition-colors">
                      {p.name}
                    </h2>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {p.description || 'No description provided.'}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/70 grid grid-cols-3 gap-2 text-[11px] text-slate-400">
                  <div className="flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{caseCount} cases</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Flag className="w-3.5 h-3.5 text-amber-400" />
                    <span>{msCount} ms</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5 text-blue-400" />
                    <span>{jiraCount} jira</span>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Create New Project Card */}
          <button
            type="button"
            onClick={onOpenNewProject}
            className="p-5 rounded-2xl border border-dashed border-slate-700 hover:border-indigo-500/60 bg-slate-900/30 hover:bg-slate-900/60 flex flex-col items-center justify-center text-center gap-2.5 min-h-[180px] transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-200">Create New Project</div>
              <div className="text-xs text-slate-400 mt-0.5">Start a fresh workspace with suites &amp; milestones</div>
            </div>
          </button>
        </div>
      </main>
    </div>
  );
}
