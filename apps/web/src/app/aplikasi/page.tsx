import { InfoPage } from '@/components/info/info-page';
import { appPage } from '@/content/app';
import { infoMetadata } from '@/lib/info';

export const metadata = infoMetadata(appPage);

export default function Page() {
  return <InfoPage page={appPage} />;
}
