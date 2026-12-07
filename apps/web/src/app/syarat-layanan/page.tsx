import { InfoPage } from '@/components/info/info-page';
import { termsPage } from '@/content/terms';
import { infoMetadata } from '@/lib/info';

export const metadata = infoMetadata(termsPage);

export default function Page() {
  return <InfoPage page={termsPage} />;
}
