export interface MyPayMethodMeta {
  id: string;
  label_ar: string;
  short_ar: string;
  color: string;
}

/**
 * Official MyPay gateway aliases (v1 documentation):
 * moamalat, masrafi-pay, yasr-pay, sahary-pay, edfali, sadad, mobicash
 */
export const ALL_MYPAY_METHODS: MyPayMethodMeta[] = [
  { id: 'yasr-pay', label_ar: 'يسر باي (Yasr Pay)', short_ar: 'يسر باي', color: '#702BE8' },
  { id: 'sadad', label_ar: 'سداد (SADAD)', short_ar: 'سداد', color: '#E11D48' },
  { id: 'edfali', label_ar: 'إدفع لي (Edfali)', short_ar: 'إدفع لي', color: '#0EA5E9' },
  { id: 'sahary-pay', label_ar: 'صحارى باي (Sahary Pay)', short_ar: 'صحارى باي', color: '#D97706' },
  { id: 'masrafi-pay', label_ar: 'مصرفي باي (Masrafi Pay)', short_ar: 'مصرفي باي', color: '#059669' },
  { id: 'moamalat', label_ar: 'بطاقات معاملات (Moamalat)', short_ar: 'معاملات', color: '#1E40AF' },
  { id: 'mobicash', label_ar: 'موبي كاش (Mobicash)', short_ar: 'موبي كاش', color: '#6D28D9' },
];

export function normalizeMyPayGatewayAlias(raw: string): string {
  return raw.trim().toLowerCase().replace(/_/g, '-');
}

export function getMyPayMethodLabel(rawId: string): string {
  const normalized = normalizeMyPayGatewayAlias(rawId);
  return ALL_MYPAY_METHODS.find((m) => m.id === normalized)?.short_ar ?? rawId;
}
