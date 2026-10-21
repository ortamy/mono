export default function HotelDemoPreview() {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
      <div className="bg-neutral-900 text-white px-4 py-2 text-sm">hotel-demo.mono</div>
      <div className="p-6 space-y-4">
        <h3 className="text-2xl font-semibold">Guesthouse Tbilisi</h3>
        <p className="text-neutral-600">Уютные номера в центре Тбилиси. Прямое бронирование без комиссии.</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="h-24 bg-neutral-100 rounded" />
          <div className="h-24 bg-neutral-100 rounded" />
          <div className="h-24 bg-neutral-100 rounded" />
        </div>
        <button className="px-4 py-2 bg-neutral-900 text-white rounded">Забронировать</button>
      </div>
    </div>
  );
}


