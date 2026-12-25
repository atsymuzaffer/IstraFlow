import { t } from './i18n'
/** Domain values → Turkish UI labels (sentence case, plain language). */

const ROLE_LABELS: Record<string, string> = {
  Admin: 'Sistem yöneticisi',
  Designer: t('Akış tasarımcısı'),
  Requester: t('Talep Sahibi'),
  Manager: t('Yönetici'),
  'Finance Manager': t('Finans Yöneticisi'),
}

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role
}

const REQUEST_STATUS_LABELS: Record<string, string> = {
  'in-progress': t('Devam ediyor'),
  cancelled: t('Geri çekildi'),
  approved: t('Onaylandı'),
  rejected: t('Reddedildi'),
  failed: t('Süreç Hatası'),
}

export function requestStatusLabel(status: string): string {
  return REQUEST_STATUS_LABELS[status] ?? status
}
