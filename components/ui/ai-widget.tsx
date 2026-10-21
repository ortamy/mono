"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";

export default function AiWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<
    { id: string; role: "user" | "assistant"; text: string }[]
  >([]);

  const handleSend = (text: string) => {
    setMessages((prev) => [...prev, { id: Date.now().toString(), role: "user", text }]);
    // Add assistant response after 1 second
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString() + "1",
          role: "assistant",
          text: "Спасибо! Я передал ваш вопрос Артему, он ответит в течение 15 минут",
        },
      ]);
    }, 1000);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Collapsed button - compact agentos style */}
      <button
        onClick={() => setOpen(true)}
        className="
          w-12 h-12
          rounded-md
          bg-white/80 backdrop-blur-md border border-agentos-line text-agentos-ink shadow-sm hover:bg-agentos-line/50 transition-all duration-300
        "
        aria-label="AI Консьерж"
      >
        <Sparkles className="w-5 h-5 text-agentos-ink" />
      </button>

      {/* Chat window - compact and elegant */}
      {open && (
        <div
          className="
            fixed
            bottom-20 right-6
            w-80
            h-96
            bg-white/90 backdrop-blur-xl border border-agentos-line rounded-2xl shadow-sm overflow-hidden transition-all duration-300
          "
        >
          <div className="p-3 border-b border-agentos-line">
            <h3 className="font-semibold text-agentos-ink text-sm">
              AI Консьерж
            </h3>
            <button
              onClick={() => setOpen(false)}
              className="ml-auto text-agentos-400 hover:text-agentos-ink text-sm"
              aria-label="Закрыть"
            >
              X
            </button>
          </div>

          <div className="p-4 h-64 overflow-y-auto space-y-2">
            {messages.map((msg) => {
                return (
                  <div
                    key={msg.id}
                    className="bg-agentos-soft text-agentos-ink float-right"
                  >
                    {msg.text}
                  </div>
                );
              })}

            <div className="p-3 border-t border-agentos-line">
              <form onSubmit={(e) => {
                e.preventDefault();
                const target = e.currentTarget as HTMLFormElement;
                const inputs = target.querySelectorAll('input');
                const input = inputs.length > 0 ? (inputs[0] as HTMLInputElement) : null;
                if (input?.value.trim()) {
                  handleSend(input.value);
                  input.value = "";
                }
              }}>
                <input
                  type="text"
                  placeholder="Сообщение..."
                  className="w-full bg-white border border-agentos-line rounded-lg px-3 py-2 text-agentos-ink placeholder-agentos-400 focus:outline-none focus:border-agentos-500 transition-colors"
                  required
                />
                <button type="submit" className="ml-2 bg-agentos-soft hover:bg-agentos-line/50 rounded-lg px-3 py-2 text-agentos-ink text-sm transition-all">
                  <span className="inline">Send</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}