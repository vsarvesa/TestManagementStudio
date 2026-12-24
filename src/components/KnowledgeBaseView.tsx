import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Plus, Search, Save, Trash2, FileText } from 'lucide-react';
import type { KnowledgeCategory, KnowledgeDoc, Project } from '../types';
import { api } from '../api';

interface Props {
  project: Project;
  docs: KnowledgeDoc[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const CATEGORIES: KnowledgeCategory[] = [
  'Feature Spec',
  'Business Rules',
  'Architecture',
  'API / Integration',
  'Known Constraints',
];

export function KnowledgeBaseView({ project, docs, onRefresh, onToast }: Props) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(docs[0]?.id || null);
  const [isCreating, setIsCreating] = useState(false);

  const [form, setForm] = useState<{
    title: string;
    category: KnowledgeCategory;
    content: string;
  }>({
    title: '',
    category: 'Feature Spec',
    content: '',
  });

  useEffect(() => {
    setIsCreating(false);
    setSelectedId(docs[0]?.id || null);
  }, [project.id]);

  const activeDoc = useMemo(() => docs.find((d) => d.id === selectedId) || null, [docs, selectedId]);

  useEffect(() => {
    if (activeDoc && !isCreating) {
      setForm({
        title: activeDoc.title,
        category: activeDoc.category,
        content: activeDoc.content,
      });
    }
  }, [activeDoc, isCreating]);

  const filteredDocs = useMemo(() => {
    if (!search.trim()) return docs;
    const q = search.toLowerCase();
    return docs.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q)
    );
  }, [docs, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    if (isCreating || !activeDoc) {
      const created = await api.createKnowledgeDoc({
        projectId: project.id,
        ...form,
      });
      setIsCreating(false);
      setSelectedId(created.id);
      await onRefresh();
      onToast(`Saved "${created.title}" to Knowledge Base`);
    } else {
      await api.updateKnowledgeDoc(activeDoc.id, form);
      await onRefresh();
      onToast(`Updated "${form.title}"`);
    }
  };

  return (
    <div className="flex h-full min-h-0 gap-4">
      {/* Left: Knowledge Base Articles */}
      <div className="w-80 shrink-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Knowledge Base</span>
          </div>
          <button
            onClick={() => {
              setIsCreating(true);
              setSelectedId(null);
              setForm({ title: '', category: 'Feature Spec', content: '' });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            New Doc
          </button>
        </div>

        <div className="p-2.5 border-b border-slate-800/60">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search feature specs & rules..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="p-2 space-y-1.5 overflow-y-auto flex-1">
          {filteredDocs.map((doc) => {
            const isSel = !isCreating && activeDoc?.id === doc.id;
            return (
              <div
                key={doc.id}
                onClick={() => {
                  setIsCreating(false);
                  setSelectedId(doc.id);
                }}
                className={`cursor-pointer p-3 rounded-xl border transition-all ${
                  isSel
                    ? 'bg-indigo-500/15 border-indigo-500/35 text-slate-100'
                    : 'bg-slate-950/30 border-slate-800/60 text-slate-300 hover:bg-slate-800/50'
                }`}
              >
                <div className="text-xs font-semibold truncate">{doc.title}</div>
                <div className="flex items-center justify-between mt-1.5 text-[10px] text-slate-400">
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">{doc.category}</span>
                  <span>{new Date(doc.updatedAt).toLocaleDateString()}</span>
                </div>
              </div>
            );
          })}

          {filteredDocs.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-500 px-3">
              No knowledge docs yet. Add feature specs, business rules, or constraints to give AI full project context.
            </div>
          )}
        </div>
      </div>

      {/* Right: Document Editor */}
      <div className="flex-1 min-w-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        {isCreating || activeDoc ? (
          <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-400" />
                  {isCreating ? 'New Project Knowledge Document' : activeDoc?.title}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Included as context when generating test cases from Jira user stories.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!isCreating && activeDoc && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteKnowledgeDoc(activeDoc.id);
                      setSelectedId(null);
                      await onRefresh();
                      onToast(`Deleted "${activeDoc.title}"`);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isCreating ? 'Create Doc' : 'Save Changes'}
                </button>
              </div>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">Title *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g., Checkout & Payment Rules"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as KnowledgeCategory })}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex-1 flex flex-col">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Feature Details, Business Rules & Existing Functionality
                </label>
                <textarea
                  rows={14}
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  placeholder="Describe how this feature works, edge cases, API contracts, permissions, or business rules..."
                  className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </form>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-3">
            <BookOpen className="w-10 h-10 text-slate-600" />
            <div className="text-sm font-semibold text-slate-200">Project Knowledge Base</div>
            <p className="text-xs text-slate-400 max-w-md">
              Document your project's features, business rules, and architecture so AI test case generation understands your domain.
            </p>
            <button
              onClick={() => {
                setIsCreating(true);
                setForm({ title: '', category: 'Feature Spec', content: '' });
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Create First Knowledge Doc
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
