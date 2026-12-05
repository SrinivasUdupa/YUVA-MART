import { supabase } from './supabase';

/**
 * Append an audit event. Never log passwords, tokens, payment credentials,
 * or unnecessary personal data in metadata.
 */
export async function logAuditEvent({
  actorId = null,
  actorEmail = null,
  action,
  entityTable,
  entityId = null,
  summary,
  metadata = {},
}) {
  if (!supabase || !action || !entityTable || !summary) return;
  try {
    await supabase.from('audit_logs').insert({
      actor_id: actorId,
      actor_email: actorEmail,
      action,
      entity_table: entityTable,
      entity_id: entityId ? String(entityId) : null,
      summary,
      metadata,
    });
  } catch (err) {
    // Non-blocking audit helper: do not mask primary DB errors, but surface in dev console
    console.warn('Audit log insert skipped:', err?.message || err);
  }
}
