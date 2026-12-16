import { NextResponse } from 'next/server';
import { verifyAdminToken } from '../../../lib/auth-verify';
import { sql } from '../../../lib/db';

/**
 * The next staff or admission code for this school.
 *
 * Two things were wrong before and they compounded.
 *
 * It read `teacher_id`, which is a bigint primary key, and matched it against
 * `^T[0-9]+$`. Postgres answered `operator does not exist: bigint ~ unknown`,
 * a catch swallowed the error, the fallback ran the same broken query, and
 * the route returned `T001` every single time. The visible staff code lives
 * in `teacher_code` (T003, T004, T110 …), which is text.
 *
 * And it opened its own `pg` Pool from DB_HOST/DB_USER rather than going
 * through lib/db.js, so it never set `app.tenant_id` — no row-level security,
 * no school scoping. `teacher_master` has a unique index on
 * (tenant_id, teacher_code), so a shared sequence across schools is wrong
 * even when the column is right.
 *
 * Together: the first teacher created got T001, and every one after that
 * failed on the unique index.
 *
 * Codes that are not `prefix + digits` — TCH101, TEST-ADM-012 — are ignored
 * rather than guessed at. They are somebody's own numbering and continuing
 * the numeric series around them is the only safe reading.
 */

function prefixFor(type) {
  switch (type) {
    case 'teacher':    return 'T';
    case 'headmaster': return 'H';
    case 'student':
    default:           return 'S';
  }
}

/**
 * The highest number already used, for this school, under this prefix.
 *
 * Written out per table rather than interpolating a table and column name,
 * because `sql` from lib/db.js is a wrapper around postgres.js, not
 * postgres.js itself — it only understands tagged-template calls. The
 * helper forms (`sql('column')` for an identifier, `sql(array)` for an IN
 * list) fall through as ordinary bind parameters, which is how a dynamic
 * version of this query ended up emitting `FROM $3`.
 */
async function highestNumber(type, prefix) {
  const capture = `^${prefix}([0-9]+)$`;
  const match = `^${prefix}[0-9]+$`;

  const rows = (type === 'teacher' || type === 'headmaster')
    ? await sql`
        SELECT max((substring(teacher_code, ${capture}))::bigint) AS max_num
        FROM teacher_master
        WHERE teacher_code ~ ${match}
      `
    : await sql`
        SELECT max((substring(admission_no, ${capture}))::bigint) AS max_num
        FROM student_master
        WHERE admission_no ~ ${match}
      `;

  return Number(rows?.[0]?.max_num ?? 0);
}

export async function GET(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json(
      { error: auth.error },
      {
        status: auth.error === 'Insufficient permissions' ? 403 : 401,
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') || 'student';
  const prefix = prefixFor(type);

  try {
    const highest = await highestNumber(type, prefix);
    const next = (Number.isFinite(highest) ? highest : 0) + 1;

    // Three digits keeps T001..T999 aligned; past that it simply grows.
    return NextResponse.json({ id: `${prefix}${String(next).padStart(3, '0')}` });
  } catch (error) {
    console.error(`Error generating ${type} ID:`, error);
    // No fallback code. Returning `${prefix}001` here is what produced the
    // collisions: it looks like an answer, and the unique index rejects it
    // the moment that code already exists. A failure the form can show is
    // better than an ID that cannot be saved.
    return NextResponse.json(
      { error: 'Could not generate an ID. Please try again.' },
      { status: 500 }
    );
  }
}
