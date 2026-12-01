export type InboxMessageType = 'career' | 'newsletter';
export type InboxMessageStatus = 'unread' | 'read' | 'shortlisted' | 'archived';

export interface ResumeAttachmentInfo {
  filename: string;
  size: number;
  formattedSize: string;
  mimetype?: string;
  url: string;
  uploadedAt?: string;
}

export interface InboxMessage {
  id: string;
  type: InboxMessageType;
  fullName: string;
  email: string;
  phone?: string;
  subject?: string;
  // Career fields
  position?: string;
  employmentType?: string;
  preferredBranch?: string;
  earliestStartDate?: string;
  coverLetter?: string;
  resume?: ResumeAttachmentInfo | null;
  // Newsletter fields
  source?: string;
  // Mailbox state
  isRead: boolean;
  isStarred: boolean;
  status: InboxMessageStatus;
  createdAt: string;
  updatedAt?: string;
}

export const INBOX_DB_ID = '00000000-0000-0000-0000-000000000008';
export const INBOX_DB_PREFIX = 'INBOX_MESSAGES:';
export const INBOX_STORAGE_KEY = 'meadow_inbox_messages_cache';
export const INBOX_UPDATED_EVENT = 'meadow_inbox_updated';

function notifyInboxUpdated(messages: InboxMessage[]) {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(INBOX_STORAGE_KEY, JSON.stringify(messages));
      window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT, { detail: messages }));
    } catch {}
  }
}

export function getCachedInboxMessages(): InboxMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(INBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

/**
 * Fetch all inbox messages directly from the backend MySQL API (/api/inbox).
 */
export async function fetchInboxMessages(): Promise<InboxMessage[]> {
  const res = await fetch(`/api/inbox?_t=${Date.now()}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('application/json')) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Unable to load inbox from database (HTTP ${res.status})${errText ? '' : ''}`
    );
  }
  const json = await res.json();
  if (!Array.isArray(json.data)) {
    throw new Error(json.error || 'Invalid inbox response from server.');
  }
  const finalMessages = [...json.data].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
  notifyInboxUpdated(finalMessages);
  return finalMessages;
}

/**
 * Submit a Newsletter subscription and persist it to MySQL.
 */
export async function submitNewsletterSubscription(
  email: string,
  source = 'Website Footer'
): Promise<{ success: boolean; data?: InboxMessage; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Please enter a valid email address.' };
  }

  try {
    const res = await fetch('/api/inbox/newsletter', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: cleanEmail, source }),
    });

    const contentType = res.headers.get('content-type') || '';
    const json = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};
    if (res.ok && json.success && json.data?.id) {
      fetchInboxMessages().catch(() => {});
      return { success: true, data: json.data };
    }
    return {
      success: false,
      error: json.error || `Failed to save newsletter subscription (HTTP ${res.status}).`,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error submitting subscription.' };
  }
}

/**
 * Submit a Career application with resume attachment and persist it to MySQL.
 */
export async function submitCareerApplication(payload: {
  fullName: string;
  email: string;
  phone: string;
  position: string;
  employmentType: string;
  preferredBranch: string;
  earliestStartDate?: string;
  coverLetter?: string;
  resume: ResumeAttachmentInfo;
}): Promise<{ success: boolean; data?: InboxMessage; error?: string }> {
  try {
    const res = await fetch('/api/inbox/career', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    const json = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};
    if (res.ok && json.success && json.data?.id) {
      fetchInboxMessages().catch(() => {});
      return { success: true, data: json.data };
    }
    return {
      success: false,
      error: json.error || `Failed to save career application to database (HTTP ${res.status}).`,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error submitting application.' };
  }
}

/**
 * Update a single inbox message (read status, starred, application status) in MySQL.
 */
export async function updateInboxMessage(id: string, updates: Partial<InboxMessage>): Promise<InboxMessage[]> {
  try {
    await fetch(`/api/inbox/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
  } catch (err) {
    console.warn('[InboxService] Update warning:', err);
  }

  return await fetchInboxMessages();
}

/**
 * Delete a single inbox message from MySQL.
 */
export async function deleteInboxMessage(id: string): Promise<InboxMessage[]> {
  try {
    await fetch(`/api/inbox/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      cache: 'no-store',
    });
  } catch (err) {
    console.warn('[InboxService] Delete warning:', err);
  }

  return await fetchInboxMessages();
}

/**
 * Batch update or delete inbox messages in MySQL.
 */
export async function batchInboxMessages(
  ids: string[],
  action: 'mark_read' | 'mark_unread' | 'delete'
): Promise<InboxMessage[]> {
  try {
    await fetch('/api/inbox/batch', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, action }),
    });
  } catch (err) {
    console.warn('[InboxService] Batch update warning:', err);
  }

  return await fetchInboxMessages();
}
