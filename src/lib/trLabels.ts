/** Domain values → Turkish UI labels (sentence case, plain language). */

const ROLE_LABELS: Record<string, string> = {
  Designer: 'Akış tasarımcısı',
  Requester: 'Talep Sahibi',
  Manager: 'Yönetici',
  'Finance Manager': 'Finans Yöneticisi',
}

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role
}

const REQUEST_STATUS_LABELS: Record<string, string> = {
  'in-progress': 'Devam ediyor',
  cancelled: 'Geri çekildi',
  approved: 'Onaylandı',
  rejected: 'Reddedildi',
  failed: 'Süreç Hatası',
}

export function requestStatusLabel(status: string): string {
  return REQUEST_STATUS_LABELS[status] ?? status
}
