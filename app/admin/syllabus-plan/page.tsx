'use client';

/**
 * Topic → chapter matching.
 *
 * When a syllabus plan is generated, each topic the board calendar names is
 * matched against this school's uploaded chapters. The ones that cannot be
 * matched confidently land here for a person to settle — until they are, the
 * topic has no chapter behind it and a teacher opening it sees nothing.
 *
 * What this screen used to be: hardcoded "Class 8 / Class 9" and
 * "Mathematics / Science" dropdowns with ids 1 and 2 (this school's real ids
 * are nothing like that), a raw chapter primary key typed into a number box,
 * document.getElementById to read it back, default white Tailwind against the
 * dark admin palette, and "All topics are matched!" shown whenever the fetch
 * returned nothing — including when it failed. On top of that the proxy did
 * not allow either endpoint through, so every call 404ed before reaching the
 * planner.
 */

import { useState, useEffect, useCallback } from 'react';
import { fetchScope, fetchUnmatchedTopics, matchTopicToChapter } from '../../../lib/syllabus-api';

const panel  = 'rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-7';
const input  = 'w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-3 text-sm text-white placeholder-white/40 outline-none focus:border-white/40 disabled:opacity-50 [color-scheme:dark] [&>option]:bg-slate-900 [&>option]:text-white';
const button = 'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-40';

type SubjectOption = { subject_id: number; subject_name: string };
type ClassOption = { class_id: number; label: string; subjects: SubjectOption[] };
type Topic = {
  plan_id: number;
  topic_name: string;
  version_no: number;
  suggested_chapter_id?: number | null;
  suggested_chapter_name?: string | null;
};

export default function SyllabusPlanPage() {
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [scopeError, setScopeError] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');

  const [topics, setTopics] = useState<Topic[]>([]);
  // null = not asked yet. Distinguishing this from an empty list is the whole
  // point: "nothing to match" and "nothing loaded" are different answers.
  const [loaded, setLoaded] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Chapter id per row, held in React rather than read back out of the DOM.
  const [chapterIds, setChapterIds] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchScope();
        setClasses(Array.isArray(data?.classes) ? data.classes : []);
      } catch (err) {
        setScopeError(err instanceof Error ? err.message : 'Could not load classes.');
      }
    })();
  }, []);

  const subjects = classes.find(c => String(c.class_id) === classId)?.subjects ?? [];

  const load = useCallback(async () => {
    if (!classId || !subjectId) return;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const data = await fetchUnmatchedTopics(classId, subjectId);
      const items: Topic[] = Array.isArray(data?.items) ? data.items : [];
      setTopics(items);
      setChapterIds(Object.fromEntries(
        items.map(t => [t.plan_id, t.suggested_chapter_id ? String(t.suggested_chapter_id) : '']),
      ));
      setLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load topics.');
      setTopics([]);
      setLoaded(false);   // a failure must not read as "all matched"
    } finally {
      setLoading(false);
    }
  }, [classId, subjectId]);

  useEffect(() => { void load(); }, [load]);

  async function confirm(topic: Topic) {
    const raw = (chapterIds[topic.plan_id] ?? '').trim();
    const chapterId = Number(raw);
    if (!raw || !Number.isInteger(chapterId) || chapterId < 1) {
      setError('Enter a valid chapter ID for that topic.');
      return;
    }
    setSaving(topic.plan_id);
    setError('');
    setNotice('');
    try {
      await matchTopicToChapter(topic.plan_id, chapterId, topic.version_no);
      setTopics(prev => prev.filter(t => t.plan_id !== topic.plan_id));
      setNotice(`"${topic.topic_name}" is now matched to chapter ${chapterId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not match that topic.');
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold">Topic to chapter matching</h1>
          <p className="mt-1 text-sm text-white/60">
            Topics the plan could not tie to one of your uploaded chapters. Until a topic is
            matched, a teacher opening it has nothing to read.
          </p>
        </header>

        {scopeError && (
          <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">{scopeError}</div>
        )}

        <section className={panel}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm">
              Class
              <select
                className={input}
                value={classId}
                onChange={e => { setClassId(e.target.value); setSubjectId(''); setTopics([]); setLoaded(false); }}
              >
                <option value="">Select a class</option>
                {classes.map(c => <option key={c.class_id} value={c.class_id}>{c.label}</option>)}
              </select>
            </label>

            <label className="space-y-2 text-sm">
              Subject
              <select
                className={input}
                value={subjectId}
                disabled={!classId}
                onChange={e => { setSubjectId(e.target.value); setTopics([]); setLoaded(false); }}
              >
                <option value="">{classId ? 'Select a subject' : 'Pick a class first'}</option>
                {subjects.map(s => <option key={s.subject_id} value={s.subject_id}>{s.subject_name}</option>)}
              </select>
            </label>
          </div>
        </section>

        {error  && <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">{notice}</div>}

        {loading && <p className="text-sm text-white/60">Loading topics…</p>}

        {!loading && !classId && (
          <p className="text-sm text-white/50">Choose a class and subject to see what needs matching.</p>
        )}

        {!loading && loaded && topics.length === 0 && (
          <div className={panel}>
            <p className="text-sm text-white/70">Every topic for this class and subject is matched.</p>
          </div>
        )}

        {!loading && topics.length > 0 && (
          <div className={`${panel} overflow-x-auto`}>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-white/50">
                  <th className="pb-3 pr-4">Topic</th>
                  <th className="pb-3 pr-4">Suggested chapter</th>
                  <th className="pb-3 pr-4">Chapter ID</th>
                  <th className="pb-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {topics.map(t => (
                  <tr key={t.plan_id}>
                    <td className="py-3 pr-4">{t.topic_name}</td>
                    <td className="py-3 pr-4 text-white/70">
                      {t.suggested_chapter_name
                        ? <span className="text-emerald-300">{t.suggested_chapter_name}</span>
                        : <span className="text-white/40">No suggestion</span>}
                    </td>
                    <td className="py-3 pr-4">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        className={`${input} w-32`}
                        placeholder="Chapter ID"
                        value={chapterIds[t.plan_id] ?? ''}
                        onChange={e => setChapterIds(prev => ({ ...prev, [t.plan_id]: e.target.value }))}
                      />
                    </td>
                    <td className="py-3">
                      <button
                        className={button}
                        disabled={saving === t.plan_id}
                        onClick={() => void confirm(t)}
                      >
                        {saving === t.plan_id ? 'Saving…' : 'Confirm match'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-xs text-white/40">
              The chapter ID is still typed by hand — the admin module has no chapters endpoint
              to turn this into a dropdown yet.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
