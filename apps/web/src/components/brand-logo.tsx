import Image from 'next/image';

/**
 * BakulanKu brand mark + wordmark.
 * Uses the generated app icon asset for the emblem and semantic theme tokens for the wordmark
 * so it adapts cleanly to both light headers and dark footers.
 */
export function BrandLogo({
  tone = 'light',
  size = 'md',
}: {
  tone?: 'light' | 'dark';
  size?: 'md' | 'lg';
}) {
  const iconSize = size === 'lg' ? 36 : 30;
  const textClass = size === 'lg' ? 'text-2xl' : 'text-lg';
  const primaryText = tone === 'dark' ? 'text-background' : 'text-foreground';
  const accentText = tone === 'dark' ? 'text-primary-soft' : 'text-primary-strong';

  return (
    <span className="inline-flex items-center gap-2.5">
      <Image
        src="/images/bakulanku-icon.png"
        alt=""
        width={iconSize}
        height={iconSize}
        priority
        className="shrink-0 rounded-lg shadow-xs"
      />
      <span className={`font-extrabold tracking-tight ${textClass}`}>
        <span className={primaryText}>Bakulan</span>
        <span className={accentText}>Ku</span>
      </span>
    </span>
  );
}
