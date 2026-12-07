import { InfoPage } from '@/components/info/info-page';
import { helpPage } from '@/content/help';
import { infoMetadata } from '@/lib/info';

export const metadata = infoMetadata(helpPage);

export default function Page() {
  return <InfoPage page={helpPage} />;
}
