'use client';

export const RADIUS_STEPS_KM = [2, 4, 8, 14, 20] as const;

/** How far from the buyer the stalls may be: five fixed steps on one slider. */
export function RadiusSlider({ value, onChange, summary }: { value: number; onChange: (km: number) => void; summary: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card/95 px-4 py-2 shadow-md backdrop-blur-md">
      <p className="text-xs font-bold text-foreground" role="status">{summary}</p>
      <input
        type="range"
        min={0}
        max={RADIUS_STEPS_KM.length - 1}
        step={1}
        value={RADIUS_STEPS_KM.indexOf(value as (typeof RADIUS_STEPS_KM)[number])}
        onChange={(event) => onChange(RADIUS_STEPS_KM[Number(event.target.value)]!)}
        aria-label="Jarak pencarian"
        aria-valuetext={`${value} km`}
        className="block h-12 w-full cursor-pointer accent-primary"
      />
      <div aria-hidden className="flex justify-between text-[11px] font-semibold text-muted-foreground">
        {RADIUS_STEPS_KM.map((km) => <span key={km}>{km} km</span>)}
      </div>
    </div>
  );
}
