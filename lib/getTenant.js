import { sql } from './db';

/**
 * The school this request is for — its name and its logo.
 *
 * This used to guess. It looked the school up by `slug = 'sss'` or `'sgs'`
 * taken from the hostname, but the real slugs are `sss-test` and `sgs-test`,
 * so the query never matched a row. It then read `tenant_name` and `name`,
 * neither of which exists on platform.tenants, and fell through to a
 * hardcoded school name and a file that was never in the repository. SSS
 * showed "Shiva Satya Sai School" and an empty circle, and because every
 * branch returned something plausible nothing ever reported an error.
 *
 * No guessing is needed. `sql` resolves the tenant from the Host header and
 * sets app.tenant_id for the transaction, and the WHERE clause below reads
 * it back through platform.current_tenant_id().
 *
 * That filter is not optional. The four registry tables — tenants,
 * tenant_domains, tenant_features, tenant_labels — have row-level security
 * switched OFF on purpose, because the resolver has to read them before it
 * knows which school is asking. So this is the one place in the module where
 * a query is not scoped for us: without the WHERE, `LIMIT 1` returns
 * whichever row the database hands back first, and SSS gets SGS's name. It
 * did, on the first run of this code.
 *
 * The name lives in `config`, where it is actually stored — there is no name
 * column on the table.
 *
 * The logo path is keyed by tenant id, the same convention faculty and
 * student use (`<tenantId>/images/logo.jpeg`). A school may override it with
 * `config.logoUrl`. When NEXT_PUBLIC_ASSETS_ORIGIN is set the files come from
 * that origin, which is how this moves to S3 or a CDN later without a code
 * change; unset, they are served from the app's own public folder.
 */
export async function getTenantName() {
  try {
    const rows = await sql`
      SELECT tenant_id, slug, config
      FROM platform.tenants
      WHERE tenant_id = platform.current_tenant_id()
      LIMIT 1
    `;

    const tenant = rows?.[0];
    if (!tenant) {
      console.error('No tenant row visible for this host.');
      return { name: 'Admin Portal', logo: null };
    }

    const config = tenant.config || {};
    const origin = (process.env.NEXT_PUBLIC_ASSETS_ORIGIN || '').replace(/\/$/, '');
    const key = `${tenant.tenant_id}/images/logo.jpeg`;

    /*
      The basePath belongs in the local path.

      This app is mounted at /admin, so its public folder is served from
      /admin/assets, not /assets. A plain <img> src is used as written — Next
      only prefixes the basePath for its own helpers — so a bare /assets/...
      goes to nginx's `location /`, which is the login app on another port.
      It answered 200 there, which made the wrong file look like the right
      one.

      With an assets origin set, the URL is absolute and no prefix applies.
    */
    const basePath = (process.env.NEXT_PUBLIC_APP_BASE_PATH || '').replace(/\/$/, '');
    const derived = origin ? `${origin}/${key}` : `${basePath}/assets/${key}`;

    return {
      name: config.schoolName || tenant.slug || 'Admin Portal',
      // null, not a path to a file that may not exist: the caller decides
      // what to show when a school has no logo yet.
      logo: config.logoUrl || derived,
    };
  } catch (error) {
    // Tenant resolution failing is worth seeing in the logs rather than
    // quietly becoming a default school name.
    console.error('Tenant lookup failed:', error.message);
    return { name: 'Admin Portal', logo: null };
  }
}
