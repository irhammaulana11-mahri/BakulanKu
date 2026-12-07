import { InfoPage } from '@/components/info/info-page';
import { privacyPage } from '@/content/privacy';
import { infoMetadata } from '@/lib/info';

export const metadata = infoMetadata(privacyPage);

export default function Page() {
  return <InfoPage page={privacyPage} />;
}
