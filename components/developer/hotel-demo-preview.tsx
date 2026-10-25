export default function HotelDemoPreview() {
  return (
    <div className="rounded-2xl border border-agentos-line bg-agentos-card shadow-sm overflow-hidden">
      <div className="bg-agentos-ink text-agentos-bg px-4 py-2 text-sm">hotel-demo.mono</div>
      <div className="p-6 space-y-4">
        <h3 className="text-2xl font-semibold">Guesthouse Tbilisi</h3>
        <p className="text-agentos-muted">Уютные номера в центре Тбилиси. Прямое бронирование без комиссии.</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="h-24 bg-agentos-soft rounded" />
          <div className="h-24 bg-agentos-soft rounded" />
          <div className="h-24 bg-agentos-soft rounded" />
        </div>
        <button className="px-4 py-2 bg-agentos-ink text-agentos-bg rounded">Забронировать</button>
      </div>
    </div>
  );
}


