import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Save,
  Trash2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  Upload,
  Sparkles,
} from 'lucide-react';
import type { AiIntegrationsConfig, KnowledgeCategory, KnowledgeDoc, Project, TestCase, TestSuite } from '../types';
import { AiGenerateCasesPage } from './AiGenerateCasesPage';
import { api } from '../api';

interface Props {
  project: Project;
  docs: KnowledgeDoc[];
  suites?: TestSuite[];
  testCases?: TestCase[];
  aiConfig?: AiIntegrationsConfig;
  onOpenAiSettings?: () => void;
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

export function KnowledgeBaseView({
  project,
  docs,
  suites = [],
  testCases = [],
  aiConfig,
  onOpenAiSettings,
  onRefresh,
  onToast,
}: Props) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(docs[0]?.id || null);
  const [isCreating, setIsCreating] = useState(false);
  const [aiGenDoc, setAiGenDoc] = useState<KnowledgeDoc | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [newFolderInput, setNewFolderInput] = useState('');
  const [showNewFolderBox, setShowNewFolderBox] = useState(false);

  const [form, setForm] = useState<{
    folder: string;
    title: string;
    category: KnowledgeCategory;
    content: string;
  }>({
    folder: 'General',
    title: '',
    category: 'Feature Spec',
    content: '',
  });

  useEffect(() => {
    setIsCreating(false);
    setSelectedId(docs[0]?.id || null);
    setCustomFolders([]);
    setCollapsedFolders(new Set());
  }, [project.id]);

  const activeDoc = useMemo(() => docs.find((d) => d.id === selectedId) || null, [docs, selectedId]);

  useEffect(() => {
    if (activeDoc && !isCreating) {
      setForm({
        folder: activeDoc.folder || 'General',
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
        (d.folder || 'General').toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q)
    );
  }, [docs, search]);

  const allFolderNames = useMemo(() => {
    const names = new Set<string>(customFolders);
    docs.forEach((d) => names.add(d.folder?.trim() || 'General'));
    if (names.size === 0) names.add('General');
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [docs, customFolders]);

  const docsByFolder = useMemo(() => {
    const map = new Map<string, KnowledgeDoc[]>();
    allFolderNames.forEach((f) => map.set(f, []));
    filteredDocs.forEach((doc) => {
      const f = doc.folder?.trim() || 'General';
      if (!map.has(f)) map.set(f, []);
      map.get(f)!.push(doc);
    });
    return map;
  }, [allFolderNames, filteredDocs]);

  const toggleFolder = (folder: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  };

  const startNewSkillInFolder = (folderName: string) => {
    setIsCreating(true);
    setSelectedId(null);
    setForm({
      folder: folderName,
      title: '',
      category: 'Feature Spec',
      content: '',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const targetFolder = form.folder.trim() || 'General';
    if (isCreating || !activeDoc) {
      const created = await api.createKnowledgeDoc({
        projectId: project.id,
        ...form,
        folder: targetFolder,
      });
      setIsCreating(false);
      setSelectedId(created.id);
      await onRefresh();
      onToast(`Saved "${created.title}" in folder "${targetFolder}"`);
    } else {
      await api.updateKnowledgeDoc(activeDoc.id, { ...form, folder: targetFolder });
      await onRefresh();
      onToast(`Updated "${form.title}"`);
    }
  };

  if (aiGenDoc) {
    return (
      <AiGenerateCasesPage
        project={project}
        initialRequirement={{
          title: aiGenDoc.title,
          description: aiGenDoc.content,
          knowledgeDocIds: [aiGenDoc.id],
        }}
        aiConfig={aiConfig}
        suites={suites}
        testCases={testCases}
        knowledgeDocs={docs}
        onBack={() => setAiGenDoc(null)}
        onOpenAiSettings={() => onOpenAiSettings?.()}
        onRefresh={onRefresh}
        onToast={onToast}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 gap-4">
      {/* Left: Folder Tree & Knowledge Skills */}
      <div className="w-80 shrink-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Knowledge Base</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewFolderBox((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
              title="New Folder"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => startNewSkillInFolder(allFolderNames[0] || 'General')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              Skill
            </button>
            <label
              title="Upload .md or .txt file into Knowledge Base"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <input
                type="file"
                accept=".md,.txt"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    onToast('File exceeds 5 MB limit');
                    return;
                  }
                  const lower = file.name.toLowerCase();
                  if (!lower.endsWith('.md') && !lower.endsWith('.txt')) {
                    onToast('Only .md and .txt files are supported');
                    return;
                  }
                  const content = await file.text();
                  const title = file.name.replace(/\.(md|txt)$/i, '').trim() || file.name;
                  const targetFolder = (isCreating ? form.folder : docs.find((d) => d.id === selectedId)?.folder) || allFolderNames[0] || 'General';
                  const created = await api.createKnowledgeDoc({
                    projectId: project.id,
                    folder: targetFolder,
                    title,
                    category: 'Feature Spec',
                    content: content.trim(),
                  });
                  await onRefresh();
                  setIsCreating(false);
                  setSelectedId(created.id);
                  onToast(`Imported "${created.title}" into ${targetFolder}`);
                }}
              />
            </label>
          </div>
        </div>

        {showNewFolderBox && (
          <div className="p-2.5 border-b border-slate-800/60 bg-slate-950/60 flex items-center gap-1.5">
            <input
              type="text"
              value={newFolderInput}
              onChange={(e) => setNewFolderInput(e.target.value)}
              placeholder="New folder name..."
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => {
                const name = newFolderInput.trim();
                if (!name) return;
                if (!customFolders.includes(name)) {
                  setCustomFolders((prev) => [...prev, name]);
                }
                setNewFolderInput('');
                setShowNewFolderBox(false);
                startNewSkillInFolder(name);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Add
            </button>
          </div>
        )}

        <div className="p-2.5 border-b border-slate-800/60">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search folders & knowledge skills..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="p-2 space-y-2 overflow-y-auto flex-1">
          {Array.from(docsByFolder.entries()).map(([folderName, folderDocs]) => {
            const isCollapsed = collapsedFolders.has(folderName);
            if (search.trim() && folderDocs.length === 0) return null;

            return (
              <div key={folderName} className="space-y-1">
                {/* Folder Header */}
                <div
                  onClick={() => toggleFolder(folderName)}
                  className="group flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer hover:bg-slate-800/50 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0 font-semibold text-slate-200">
                    {isCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {isCollapsed ? (
                      <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span className="truncate">{folderName}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-[10px] text-slate-400 px-1.5 py-0.2 rounded bg-slate-800/80">
                      {folderDocs.length}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startNewSkillInFolder(folderName);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-indigo-300"
                      title={`Add knowledge skill in ${folderName}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Knowledge Skills inside Folder */}
                {!isCollapsed && (
                  <div className="pl-4 space-y-1">
                    {folderDocs.map((doc) => {
                      const isSel = !isCreating && activeDoc?.id === doc.id;
                      return (
                        <div
                          key={doc.id}
                          onClick={() => {
                            setIsCreating(false);
                            setSelectedId(doc.id);
                          }}
                          className={`cursor-pointer p-2.5 rounded-xl border transition-all ${
                            isSel
                              ? 'bg-indigo-500/15 border-indigo-500/35 text-slate-100'
                              : 'bg-slate-950/30 border-slate-800/60 text-slate-300 hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="text-xs font-medium truncate flex items-center gap-1.5">
                            <FileText className="w-3 h-3 text-indigo-400 shrink-0" />
                            <span className="truncate">{doc.title}</span>
                          </div>
                          <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400 pl-4">
                            <span className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">{doc.category}</span>
                            <span>{new Date(doc.updatedAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                      );
                    })}
                    {folderDocs.length === 0 && (
                      <div className="px-2.5 py-2 text-[11px] text-slate-500 italic">
                        Empty folder — click + to add a skill
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Knowledge Skill Editor */}
      <div className="flex-1 min-w-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        {isCreating || activeDoc ? (
          <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-400" />
                  {isCreating ? 'New Knowledge Skill' : activeDoc?.title}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Folder: <span className="text-slate-200 font-medium">{form.folder || 'General'}</span> • Included as context when generating test cases from Jira stories.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!isCreating && activeDoc && (
                  <>
                    <button
                      type="button"
                      onClick={() => setAiGenDoc(activeDoc)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 text-xs font-medium"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Generate Test Cases
                    </button>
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
                  </>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isCreating ? 'Create Skill' : 'Save Changes'}
                </button>
              </div>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Folder *</label>
                  <input
                    type="text"
                    list="kb-folders-list"
                    required
                    value={form.folder}
                    onChange={(e) => setForm({ ...form, folder: e.target.value })}
                    placeholder="e.g., Checkout & Payments"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <datalist id="kb-folders-list">
                    {allFolderNames.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Skill Title *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g., Checkout & Payment Rules"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as KnowledgeCategory })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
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
                  Knowledge Skill Content (Feature Details, Business Rules &amp; Existing Functionality)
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
              Organize your project&apos;s knowledge skills into folders so AI test case generation understands your domain.
            </p>
            <button
              onClick={() => startNewSkillInFolder('General')}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Create First Knowledge Skill
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
