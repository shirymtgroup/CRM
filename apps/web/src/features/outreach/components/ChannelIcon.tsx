// The icon of a channel (e-mail, LinkedIn, WhatsApp): labelled when it stands alone, hidden when text names the
// channel beside it.

import { Mail, MessageCircle, Send, UserRound } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { channelLabel } from '../labels.ts';

export function ChannelIcon({ channel, size = 16, labelled = false, className = '' }: {
  channel: string;
  size?: number;
  labelled?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const props = labelled
    ? { size, className, role: 'img', 'aria-label': channelLabel(t, channel) }
    : { size, className, 'aria-hidden': true as const };
  if (channel === 'email') return <Mail {...props} />;
  if (channel === 'linkedin') return <UserRound {...props} />;
  if (channel === 'whatsapp') return <MessageCircle {...props} />;
  return <Send {...props} />;
}
