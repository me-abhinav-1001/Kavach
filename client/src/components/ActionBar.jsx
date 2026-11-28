import { FileWarning, IndianRupee, MessageCircle, Phone } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

/**
 * Phone-only bar pinned to the bottom so the two most important actions are always one tap
 * away, however far the senior has scrolled. Hidden on laptops (actions sit beside the content).
 */
export default function ActionBar({ result, onEscalate, onSkip, busy }) {
  const { t } = useI18n();
  if (!result) return null;
  const primaryAlert = (result.actionPacket?.familyAlerts ?? result.familyAlert?.alerts ?? [])[0];
  let left;
  let right;
  if (result.actionPacket) {
    left = (
      <a href="tel:1930" className="btn min-w-0 flex-1 basis-0 px-3 text-center text-base leading-tight bg-crimson text-white">
        <Phone aria-hidden className="h-5 w-5 shrink-0" />
        <span className="min-w-0 break-words">{t('packet.call')}</span>
      </a>
    );
    right = primaryAlert && (
      <a href={primaryAlert.url} target="_blank" rel="noopener noreferrer" className="btn min-w-0 flex-1 basis-0 px-3 text-center text-base leading-tight bg-emerald-700 text-white">
        <MessageCircle aria-hidden className="h-5 w-5 shrink-0" />
        WhatsApp
      </a>
    );
  } else if (result.needsFollowUp) {
    left = (
      <a href="tel:1930" className="btn min-w-0 flex-1 basis-0 px-3 text-center text-base leading-tight bg-white text-crimson ring-2 ring-crimson">
        <Phone aria-hidden className="h-5 w-5 shrink-0" />
        <span className="min-w-0 break-words">{t('packet.call')}</span>
      </a>
    );
    right = (
      <button type="button" onClick={onSkip} disabled={busy} className="btn min-w-0 flex-1 basis-0 px-3 text-center text-base leading-tight bg-crimson text-white">
        <FileWarning aria-hidden className="h-5 w-5 shrink-0" />
        <span className="min-w-0 break-words">{t('followup.generate')}</span>
      </button>
    );
  } else {
    left = primaryAlert && (
      <a href={primaryAlert.url} target="_blank" rel="noopener noreferrer" className="btn min-w-0 flex-1 basis-0 px-3 text-center text-base leading-tight bg-emerald-700 text-white">
        <MessageCircle aria-hidden className="h-5 w-5 shrink-0" />
        <span className="min-w-0 truncate">{primaryAlert.name ?? 'WhatsApp'}</span>
      </a>
    );
    right = (
      <button type="button" onClick={onEscalate} disabled={busy} className="btn min-w-0 flex-1 basis-0 px-3 text-center text-base leading-tight bg-white text-crimson ring-2 ring-crimson">
        <IndianRupee aria-hidden className="h-5 w-5 shrink-0" />
        <span className="min-w-0 break-words">{t('verdict.alreadySent')}</span>
      </button>
    );
  }
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 animate-rise border-t border-white/70 bg-white/80 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.25)] backdrop-blur-xl lg:hidden">
      <div className="mx-auto flex max-w-2xl gap-2 text-base">
        {left}
        {right}
      </div>
    </div>
  );
}
