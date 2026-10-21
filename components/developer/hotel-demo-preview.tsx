export default function HotelDemoPreview() {
  return (
    <div className="rounded-2xl border border-[var(--d-line)] bg-[var(--d-surface)] overflow-hidden">
      <div className="bg-[var(--d-soft)] text-[var(--d-ink)] px-4 py-2 text-sm border-b border-[var(--d-line)]">hotel-demo.mono</div>
      <div className="p-6 space-y-4">
        <h3 className="text-2xl font-semibold">Guesthouse Tbilisi</h3>
        <p className="text-[var(--d-muted)]">Уютные номера в центре Тбилиси. Прямое бронирование без комиссии.</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="h-24 bg-[var(--d-soft)] rounded" />
          <div className="h-24 bg-[var(--d-soft)] rounded" />
          <div className="h-24 bg-[var(--d-soft)] rounded" />
        </div>
        <button className="px-4 py-2 bg-[var(--d-ink)] text-[var(--d-bg)] rounded">Забронировать</button>
      </div>
    </div>
  );
}

