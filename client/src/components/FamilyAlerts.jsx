import { MessageCircle } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

/** One WhatsApp button per SOS contact (primary first, bigger). With none saved, WhatsApp's own picker opens. */
export default function FamilyAlerts({ alerts = [], labelKey = 'verdict.alertNamed', familyKey = 'verdict.alertFamily', className }) {
  const { t } = useI18n();
  if (!alerts.length) return null;
  return (
    <div className={cx('grid gap-2', className)}>
      {alerts.map((a, i) => (
        <a
          key={a.url}
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          className={cx('btn text-white', i === 0 ? 'bg-emerald-700 hover:bg-emerald-800' : 'min-h-[48px] bg-emerald-600 text-base hover:bg-emerald-700')}
        >
          <MessageCircle aria-hidden className="h-5 w-5" />
          {a.name ? t(labelKey, { name: a.relation ? `${a.name} (${a.relation})` : a.name }) : t(familyKey)}
        </a>
      ))}
    </div>
  );
}
