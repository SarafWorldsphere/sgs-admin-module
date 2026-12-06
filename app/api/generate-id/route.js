
import { NextResponse } from 'next/server';
import { withTransaction } from '../../../lib/db';

function getConfig(type) {
  if (type === 'teacher') {
    return { prefix: 'T', table: 'teacher' };
  }

  if (type === 'headmaster') {
    return { prefix: 'H', table: 'teacher' };
  }

  if (type === 'student') {
    return { prefix: 'S', table: 'student' };
  }

  return null;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') || 'student';
  const config = getConfig(type);

  if (!config) {
    return NextResponse.json(
      { error: 'Invalid ID type' },
      { status: 400 }
    );
  }

  const { prefix, table } = config;

  try {
    const id = await withTransaction(async (tx) => {
      // Prevent simultaneous requests from generating the same ID.
      await tx`
        SELECT pg_advisory_xact_lock(
          hashtext(${`sgs_id_${table}_${prefix}`})
        )
      `;

      let rows;

      if (table === 'teacher') {
        rows = await tx`
          SELECT COALESCE(
            MAX(
              substring(
                teacher_id
                from ${'^' + prefix + '([0-9]+)$'}
              )::bigint
            ),
            0
          ) AS max_id
          FROM sgs_teacher_master
          WHERE teacher_id ~ ${'^' + prefix + '[0-9]+$'}
        `;
      } else {
        rows = await tx`
          SELECT COALESCE(
            MAX(
              substring(
                admission_no
                from ${'^' + prefix + '([0-9]+)$'}
              )::bigint
            ),
            0
          ) AS max_id
          FROM sgs_student_master
          WHERE admission_no ~ ${'^' + prefix + '[0-9]+$'}
        `;
      }

      const nextNumber = Number(rows[0]?.max_id || 0) + 1;

      return `${prefix}${String(nextNumber).padStart(3, '0')}`;
    });

    return NextResponse.json({ id });

  } catch (error) {
    console.error(`Failed to generate ${type} ID:`, error);

    // Never return a duplicate fallback ID.
    return NextResponse.json(
      { error: `Unable to generate ${type} ID. Please retry.` },
      { status: 500 }
    );
  }
}
