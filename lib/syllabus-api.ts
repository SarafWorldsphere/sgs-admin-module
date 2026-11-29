// lib/syllabus-api.ts
//
// The browser's API prefix comes from NEXT_PUBLIC_APP_BASE_PATH, which
// next.config.js derives from the Next basePath at build time. This file used
// to hardcode "/admin/..." — exactly the competing prefix docs/academic-setup.md
// warns against, and it would break silently the day the basePath changed.

const BASE = (process.env.NEXT_PUBLIC_APP_BASE_PATH || '').replace(/\/+$/, '');

function url(path: string): string {
  return `${BASE}/api/${path.replace(/^\/+/, '')}`;
}

async function detailFrom(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => ({} as Record<string, unknown>));
  const detail = (body as Record<string, unknown>).detail ?? (body as Record<string, unknown>).error;
  if (typeof detail === 'string' && detail.trim()) return detail;
  // FastAPI sends an array of field errors for a validation failure.
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] as Record<string, unknown>;
    if (typeof first?.msg === 'string') return first.msg;
  }
  return fallback;
}

/** Classes and subjects for this school, with ids. */
export async function fetchScope() {
  const res = await fetch(url('syllabus-scope'), { cache: 'no-store' });
  if (!res.ok) throw new Error(await detailFrom(res, 'Failed to load classes and subjects'));
  return res.json();
}

/** Generated topics that have not been tied to a chapter yet. */
export async function fetchUnmatchedTopics(classId: string, subjectId: string) {
  const res = await fetch(
    url(`academic-setup/syllabus-plan/unmatched?class_id=${encodeURIComponent(classId)}&subject_id=${encodeURIComponent(subjectId)}`),
    { cache: 'no-store' },
  );
  if (!res.ok) throw new Error(await detailFrom(res, 'Failed to fetch unmatched topics'));
  return res.json();
}

/**
 * Tie one topic to a chapter.
 *
 * version_no is sent back as read: the planner rejects the write if the row
 * has changed since, so two admins matching the same queue cannot overwrite
 * each other silently.
 */
export async function matchTopicToChapter(planId: number, chapterId: number, versionNo: number) {
  const res = await fetch(url(`academic-setup/syllabus-plan/${planId}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chapter_id: chapterId, version_no: versionNo }),
  });
  if (!res.ok) throw new Error(await detailFrom(res, 'Failed to match topic'));
  return res.json();
}
